/**
 * BeanTelligence — Screen 2: Effortless Coffee Entry & Edit (`entry`)
 *  - Calm Apple HIG Segmented Track: AI Bag Lookup | Enter Manually
 *  - Zero duplicate Bag Name/Roaster fields above AI prompt & zero rainbow step pills (BT-077, BT-079)
 *  - ZERO native <select> and ZERO naked <input type="checkbox"> anywhere (BT-078):
 *    custom tactile chip groups (Elevation Class, Species, Decaf) & ARIA role="switch" toggles
 *  - Strict inline validation blocking impossible elevation, weight, price, future date, or empty name (BT-034)
 *  - `Save & Pick Brewer` routes honestly to `#/gear` (BT-035)
 */

import type {
  AiCoffeeParseResult,
  CoffeeBag,
  CoffeeSpecies,
  DecafProcess,
  ElevationClass,
  ProcessMethod,
  RoastLevel,
} from '../../core/contracts.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  createCoffeeId,
  escapeHtml,
  formatProcessLabel,
  formatRoastLabel,
  normalizeBagNotes,
} from '../utils/formatters.ts';

type EntryTab = 'ai' | 'manual';

export interface CoffeeEntryController extends ScreenController {
  startEditing(bag: CoffeeBag): void;
  clearEditing(): void;
}

const ROAST_STEPS: ReadonlyArray<{ id: RoastLevel; label: string; swatch: string }> = [
  { id: 'light', label: 'Light', swatch: 'var(--color-roast-light)' },
  { id: 'medium_light', label: 'Med-Light', swatch: 'var(--color-roast-med-light)' },
  { id: 'medium', label: 'Medium', swatch: 'var(--color-roast-medium)' },
  { id: 'medium_dark', label: 'Med-Dark', swatch: 'var(--color-roast-med-dark)' },
  { id: 'dark', label: 'Dark', swatch: 'var(--color-roast-dark)' },
];

const PRIMARY_PROCESS_IDS = new Set<ProcessMethod>(['washed', 'natural', 'honey', 'anaerobic']);

const PROCESS_OPTIONS: ReadonlyArray<{ id: ProcessMethod; label: string }> = [
  { id: 'washed', label: 'Washed' },
  { id: 'natural', label: 'Natural' },
  { id: 'honey', label: 'Honey' },
  { id: 'anaerobic', label: 'Anaerobic' },
  { id: 'thermal_shock', label: 'Thermal Shock' },
  { id: 'co_ferment', label: 'Co-ferment' },
  { id: 'carbonic', label: 'Carbonic' },
  { id: 'wet_hulled', label: 'Wet-Hulled' },
  { id: 'unknown', label: 'Not sure' },
];

const ELEVATION_CLASS_OPTIONS: ReadonlyArray<{ id: ElevationClass; label: string }> = [
  { id: 'unknown', label: 'Not sure' },
  { id: 'low', label: 'Low (<1200m)' },
  { id: 'mid', label: 'Mid (1200–1600m)' },
  { id: 'high', label: 'High (1600–2000m)' },
  { id: 'very_high', label: 'Very High (2000m+)' },
];

const SPECIES_OPTIONS: ReadonlyArray<{ id: CoffeeSpecies; label: string }> = [
  { id: 'arabica', label: 'Arabica' },
  { id: 'robusta', label: 'Robusta' },
  { id: 'blend', label: 'Blend' },
  { id: 'liberica', label: 'Liberica' },
  { id: 'excelsa', label: 'Excelsa' },
  { id: 'unknown', label: 'Unknown' },
];

const DECAF_OPTIONS: ReadonlyArray<{ id: DecafProcess; label: string }> = [
  { id: 'none', label: 'Regular' },
  { id: 'ea_sugarcane', label: 'EA Sugarcane' },
  { id: 'swiss_water', label: 'Swiss Water' },
  { id: 'mountain_water', label: 'Mountain Water' },
  { id: 'co2', label: 'CO2 Decaf' },
  { id: 'unknown', label: 'Other Decaf' },
];

interface EntryValidationResult {
  readonly ok: boolean;
  readonly errors: string[];
  readonly invalidFieldIds: string[];
  readonly firstFieldId?: string;
}

function validateCoffeeEntryInputs(inputs: {
  nameEl: HTMLInputElement;
  elevMEl: HTMLInputElement;
  weightEl: HTMLInputElement;
  priceEl: HTMLInputElement;
  roastDateEl: HTMLInputElement;
}): EntryValidationResult {
  const errors: string[] = [];
  const invalidFieldIds: string[] = [];

  const pushErr = (msg: string, fieldId: string): void => {
    errors.push(msg);
    if (!invalidFieldIds.includes(fieldId)) invalidFieldIds.push(fieldId);
  };

  if (!inputs.nameEl.value.trim()) {
    pushErr('Please enter a coffee name.', 'bt-bag-name');
  }

  if (inputs.elevMEl.validity.badInput) {
    pushErr('Elevation must be a valid number between 100 and 3,500 meters.', 'bt-bag-elev-m');
  } else if (inputs.elevMEl.value.trim()) {
    const elev = Number(inputs.elevMEl.value);
    if (!Number.isFinite(elev) || elev < 100 || elev > 3500) {
      pushErr('Elevation must be between 100 and 3,500 meters.', 'bt-bag-elev-m');
    }
  }

  if (inputs.weightEl.validity.badInput) {
    pushErr('Bag weight must be a valid number between 1 and 10,000 grams.', 'bt-bag-weight');
  } else if (inputs.weightEl.value.trim()) {
    const weight = Number(inputs.weightEl.value);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 10000) {
      pushErr('Bag weight must be between 1 and 10,000 grams.', 'bt-bag-weight');
    }
  }

  if (inputs.priceEl.validity.badInput) {
    pushErr('Price must be a valid dollar amount between $0 and $2,000.', 'bt-bag-price');
  } else if (inputs.priceEl.value.trim()) {
    const price = Number(inputs.priceEl.value);
    if (!Number.isFinite(price) || price < 0 || price > 2000) {
      pushErr('Price must be between $0 and $2,000.', 'bt-bag-price');
    }
  }

  if (inputs.roastDateEl.validity.badInput) {
    pushErr('Enter a valid roast date.', 'bt-bag-roast-date');
  } else if (inputs.roastDateEl.value.trim()) {
    const iso = inputs.roastDateEl.value.trim().slice(0, 10);
    const parsed = Date.parse(`${iso}T00:00:00Z`);
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!Number.isFinite(parsed) || iso < '2010-01-01') {
      pushErr('Enter a valid roast date.', 'bt-bag-roast-date');
    } else if (iso > todayIso) {
      pushErr('Roast date cannot be in the future.', 'bt-bag-roast-date');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    invalidFieldIds,
    firstFieldId: invalidFieldIds[0],
  };
}

export function createCoffeeEntryScreen(actions: UiActions): CoffeeEntryController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'entry';
  root.setAttribute('aria-label', 'Add or Edit a Coffee Bag');

  let entryTab: EntryTab = 'ai';
  let editingBag: CoffeeBag | null = null;
  let promptPreviewOpen = false;
  let selectedRoast: RoastLevel = 'medium_light';
  let selectedProcess: ProcessMethod = 'washed';
  let selectedElevClass: ElevationClass = 'unknown';
  let selectedSpecies: CoffeeSpecies = 'arabica';
  let selectedDecaf: DecafProcess = 'none';
  let isBlend = false;
  let isFrozen = false;
  let labDrawerOpen = false;
  let moreProcessOpen = false;
  let editAiOpen = false;
  let lastParseResult: AiCoffeeParseResult | null = null;

  root.innerHTML = `
    <div class="bt-screen-head">
      <div class="bt-screen-head__copy">
        <h1 data-entry-heading="1">Add a Coffee</h1>
        <p class="kp-hint kp-hidden" data-entry-sub="1"></p>
      </div>
      <div class="bt-sliding-track" role="group" aria-label="Entry method" data-entry-mode-track="1">
        <button type="button" class="bt-sliding-track__opt" data-entry-tab="ai" aria-pressed="true">AI Bag Lookup</button>
        <button type="button" class="bt-sliding-track__opt" data-entry-tab="manual" aria-pressed="false">Enter Manually</button>
      </div>
    </div>

    <div class="bt-ai-workshop" data-entry-ai-pane="1">
      <div class="bt-ai-workshop__head">
        <img src="./art/beanjamin/wave.png" class="bt-bean-companion bt-bean-companion--lg" data-entry-beanjamin="1" alt="Beanjamin" width="80" height="80" decoding="async" />
        <div style="min-width:0;flex:1;">
          <h2>AI Bag Scanner</h2>
          <p class="kp-hint" style="margin-top:2px;">Copy the prompt for ChatGPT, Claude, or Gemini, then paste the reply or any roaster page below.</p>
        </div>
      </div>

      <div class="bt-row">
        <button type="button" class="bt-btn bt-btn--clay" data-ai-copy="1">
          ${renderUiIcon('copy', { size: 18 })}
          <span>Copy Universal AI Prompt</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-ai-preview-toggle="1" aria-expanded="false">
          <span>Preview prompt</span>
          ${renderUiIcon('chevronDown', { size: 16 })}
        </button>
        <span class="kp-hint" data-ai-copy-status="1"></span>
      </div>

      <div class="kp-hidden" data-ai-prompt-wrap="1">
        <label class="kp-sr-only" for="bt-ai-prompt-box">Generated Universal AI Prompt</label>
        <textarea id="bt-ai-prompt-box" class="bt-prompt-preview" readonly></textarea>
      </div>

      <div class="kp-field">
        <label class="kp-label" for="bt-ai-paste">Paste AI Reply or Roaster Page Text</label>
        <textarea id="bt-ai-paste" class="kp-textarea" placeholder="Paste the reply from your AI (or text copied straight from the roaster website)..."></textarea>
      </div>

      <div class="bt-row">
        <button type="button" class="bt-btn bt-btn--terracotta" data-ai-parse="1">
          ${renderUiIcon('paste', { size: 18 })}
          <span>Auto-Fill Coffee Fields</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-ai-clear-paste="1">Clear</button>
      </div>
      <div class="bt-row" style="gap:8px;" data-ai-parse-feedback="1"></div>
    </div>

    <form class="bt-stack kp-hidden" data-entry-form="1" novalidate>
      <div class="bt-stack bt-stack--sm kp-hidden" data-edit-ai-wrap="1">
        <button type="button" class="bt-drawer-toggle" data-edit-ai-toggle="1" aria-expanded="false">
          <span>Update fields with AI prompt or bag text</span>
          ${renderUiIcon('chevronDown', { size: 18 })}
        </button>
        <div class="bt-form-card kp-hidden" data-edit-ai-body="1">
          <p class="kp-hint">Copy an AI prompt pre-filled with this coffee, or paste updated roaster text to enrich only newly parsed fields without losing brew history.</p>
          <div class="bt-row">
            <button type="button" class="bt-btn bt-btn--clay bt-btn--compact" data-edit-ai-copy="1">
              ${renderUiIcon('copy', { size: 16 })}
              <span>Copy AI Prompt</span>
            </button>
            <span class="kp-hint" data-edit-ai-copy-status="1"></span>
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-edit-ai-paste">Paste AI Reply or Bag Text</label>
            <textarea id="bt-edit-ai-paste" class="kp-textarea" style="min-height:84px;" placeholder="Paste updated tasting notes, elevation, varietal, or AI reply..."></textarea>
          </div>
          <div class="bt-row">
            <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-edit-ai-parse="1">
              ${renderUiIcon('paste', { size: 16 })}
              <span>Merge Parsed Fields</span>
            </button>
            <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-edit-ai-clear="1">Clear</button>
          </div>
          <div class="bt-row" style="gap:6px;" data-edit-ai-feedback="1"></div>
        </div>
      </div>

      <div class="bt-bag-label-card" data-bag-preview="1" data-bag-roast="medium_light" data-bag-poster="forest" data-bag-flipped="false" aria-live="polite">
        <svg class="bt-bag-label-card__watermark" viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="115" cy="115" r="24" fill="none" stroke="currentColor" stroke-width="2"/>
          <circle cx="115" cy="115" r="46" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="6 5"/>
          <circle cx="115" cy="115" r="70" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <path d="M22 140L64 82L96 116L124 74L154 140" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        </svg>
        <div class="bt-bag-label-card__band">
          <label class="kp-sr-only" for="bt-bag-roaster">Roaster</label>
          <input id="bt-bag-roaster" class="bt-bag-label-card__roaster-input" type="text" list="bt-known-roasters" placeholder="ROASTER (OPTIONAL)" />
          <datalist id="bt-known-roasters" data-roaster-datalist="1"></datalist>
          <span class="bt-bag-label-card__spec bt-tnum" data-preview-spec-badge="1">Med-Light</span>
        </div>
        <div class="bt-bag-label-card__body">
          <label class="kp-sr-only" for="bt-bag-name">Coffee Name *</label>
          <input id="bt-bag-name" class="bt-bag-label-card__name-input" type="text" required list="bt-known-coffees" placeholder="Coffee Name *" />
          <datalist id="bt-known-coffees" data-coffee-datalist="1"></datalist>
          <div class="bt-row bt-row--between" style="flex-wrap:nowrap;gap:8px;align-items:center;">
            <div class="bt-bag-label-card__meta bt-tnum" data-preview-meta="1">Washed · Origin optional</div>
            <button type="button" class="bt-bag-flip-btn" data-lab-drawer-btn="1" aria-expanded="false">
              <span data-bag-flip-label="1">Flip Specs &#8635;</span>
            </button>
          </div>
          <div class="bt-bag-label-card__notes" data-preview-notes="1"></div>
        </div>
      </div>

      <div class="bt-form-card" data-bag-front-fields="1">
        <div class="kp-field">
          <div class="bt-row bt-row--between">
            <span class="kp-label">Roast Level</span>
            <button type="button" class="kp-ticket kp-ticket--btn" data-roast-unknown="1" aria-pressed="false">Not sure</button>
          </div>
          <div class="bt-roast-track" role="group" aria-label="Roast level">
            ${ROAST_STEPS.map(
              (step) => `
                <button type="button" class="bt-roast-step" data-entry-roast="${step.id}" aria-pressed="${step.id === selectedRoast ? 'true' : 'false'}">
                  <span class="bt-roast-step__swatch" style="background-color:${step.swatch};"></span>
                  <span>${step.label}</span>
                </button>
              `,
            ).join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Process Method</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Process method">
            ${PROCESS_OPTIONS.map(
              (proc) =>
                `<button type="button" class="kp-rocker__key ${PRIMARY_PROCESS_IDS.has(proc.id) ? '' : 'kp-hidden'}" data-entry-process="${proc.id}" ${PRIMARY_PROCESS_IDS.has(proc.id) ? '' : 'data-extra-proc="1"'} aria-pressed="${proc.id === selectedProcess ? 'true' : 'false'}">${proc.label}</button>`,
            ).join('')}
            <button type="button" class="kp-rocker__key" data-proc-more="1" aria-expanded="false">+ More</button>
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-origin">Origin / Country</label>
            <input id="bt-bag-origin" class="kp-input" type="text" placeholder="e.g. Ethiopia, Guji or Colombia" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-roast-date">Roast Date (optional)</label>
            <input id="bt-bag-roast-date" class="kp-input kp-tnum" type="date" />
          </div>
        </div>

        <div class="kp-field">
          <label class="kp-label" for="bt-bag-notes">Tasting Notes on Bag</label>
          <input id="bt-bag-notes" class="kp-input" type="text" placeholder="e.g. Peach, Clover Honey, Blueberry" />
        </div>
      </div>

      <div class="bt-form-card bt-bag-back-sheet kp-hidden" data-lab-drawer="1">
        <div class="bt-row bt-row--between" style="padding-bottom:6px;box-shadow:inset 0 -1px 0 var(--hairline);">
          <strong style="font-family:var(--font-display);font-size:1.05rem;">Back of Bag &middot; Lab Specs</strong>
          <button type="button" class="bt-quiet-link" data-lab-drawer-btn="1">&larr; Bag Front</button>
        </div>
        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-elev-m">Elevation (meters)</label>
            <input id="bt-bag-elev-m" class="kp-input kp-tnum" type="number" min="100" max="3500" step="50" placeholder="e.g. 1950" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-varietal">Varietal / Cultivar</label>
            <input id="bt-bag-varietal" class="kp-input" type="text" placeholder="e.g. Geisha, Pink Bourbon" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-weight">Bag Weight (g)</label>
            <input id="bt-bag-weight" class="kp-input kp-tnum" type="number" min="1" max="10000" placeholder="340" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-price">Price ($)</label>
            <input id="bt-bag-price" class="kp-input kp-tnum" type="number" min="0" max="2000" step="0.01" placeholder="22.00" />
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Elevation Class</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Elevation class">
            ${ELEVATION_CLASS_OPTIONS.map(
              (opt) =>
                `<button type="button" class="kp-rocker__key" data-entry-elev-class="${opt.id}" aria-pressed="${opt.id === selectedElevClass ? 'true' : 'false'}">${opt.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Species</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Coffee species">
            ${SPECIES_OPTIONS.map(
              (opt) =>
                `<button type="button" class="kp-rocker__key" data-entry-species="${opt.id}" aria-pressed="${opt.id === selectedSpecies ? 'true' : 'false'}">${opt.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Decaf Process</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Decaf process">
            ${DECAF_OPTIONS.map(
              (opt) =>
                `<button type="button" class="kp-rocker__key" data-entry-decaf="${opt.id}" aria-pressed="${opt.id === selectedDecaf ? 'true' : 'false'}">${opt.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="bt-form-grid">
          <button type="button" class="bt-switch-row" role="switch" aria-checked="false" data-entry-blend="1">
            <span class="bt-switch-row__copy">
              <span class="bt-switch-row__title">Multi-Origin Blend</span>
              <span class="bt-switch-row__sub">Combines beans from multiple farms or origins</span>
            </span>
            <span class="bt-switch-track" aria-hidden="true"><span class="bt-switch-thumb"></span></span>
          </button>

          <button type="button" class="bt-switch-row" role="switch" aria-checked="false" data-entry-frozen="1">
            <span class="bt-switch-row__copy">
              <span class="bt-switch-row__title">Stored Frozen</span>
              <span class="bt-switch-row__sub">Pauses CO2 degassing clock for freezer doses</span>
            </span>
            <span class="bt-switch-track" aria-hidden="true"><span class="bt-switch-thumb"></span></span>
          </button>
        </div>
      </div>

      <p class="kp-ticket kp-ticket--berry kp-hidden" data-entry-error="1" role="alert"></p>

      <div class="bt-row" data-entry-submit-row="1">
        <button type="submit" class="bt-btn bt-btn--terracotta kp-btn--lg" data-entry-primary-btn="1">
          ${renderUiIcon('brewer', { size: 20 })}
          <span data-entry-primary-label="1">Save &amp; Pick Brewer</span>
        </button>
        <button type="button" class="bt-btn kp-btn--lg" data-save-only="1">
          ${renderUiIcon('check', { size: 18 })}
          <span>Save to My Coffees</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text kp-hidden" data-cancel-edit="1">Cancel Edit</button>
        <button type="button" class="bt-btn bt-btn--text" data-entry-reset="1">Clear</button>
      </div>
    </form>
  `;

  const headingEl = root.querySelector('[data-entry-heading]') as HTMLElement;
  const subEl = root.querySelector('[data-entry-sub]') as HTMLElement;
  const modeTrackEl = root.querySelector('[data-entry-mode-track]') as HTMLElement;

  const aiPaneEl = root.querySelector('[data-entry-ai-pane]') as HTMLElement;
  const entryBeanjaminEl = root.querySelector('[data-entry-beanjamin]') as HTMLImageElement;
  const aiPromptWrap = root.querySelector('[data-ai-prompt-wrap]') as HTMLElement;
  const aiPromptToggleBtn = root.querySelector('[data-ai-preview-toggle]') as HTMLButtonElement;
  const aiPromptBox = root.querySelector('#bt-ai-prompt-box') as HTMLTextAreaElement;
  const aiCopyStatus = root.querySelector('[data-ai-copy-status]') as HTMLElement;
  const aiPasteEl = root.querySelector('#bt-ai-paste') as HTMLTextAreaElement;
  const aiParseBtn = root.querySelector('[data-ai-parse]') as HTMLButtonElement;
  const aiFeedbackEl = root.querySelector('[data-ai-parse-feedback]') as HTMLElement;

  const form = root.querySelector('[data-entry-form]') as HTMLFormElement;
  const editAiWrapEl = root.querySelector('[data-edit-ai-wrap]') as HTMLElement;
  const editAiToggleBtn = root.querySelector('[data-edit-ai-toggle]') as HTMLButtonElement;
  const editAiBodyEl = root.querySelector('[data-edit-ai-body]') as HTMLElement;
  const editAiCopyStatusEl = root.querySelector('[data-edit-ai-copy-status]') as HTMLElement;
  const editAiPasteEl = root.querySelector('#bt-edit-ai-paste') as HTMLTextAreaElement;
  const editAiFeedbackEl = root.querySelector('[data-edit-ai-feedback]') as HTMLElement;
  const nameEl = root.querySelector('#bt-bag-name') as HTMLInputElement;
  const coffeeDatalistEl = root.querySelector('[data-coffee-datalist]') as HTMLDataListElement;
  const roasterEl = root.querySelector('#bt-bag-roaster') as HTMLInputElement;
  const roasterDatalistEl = root.querySelector('[data-roaster-datalist]') as HTMLDataListElement;
  const originEl = root.querySelector('#bt-bag-origin') as HTMLInputElement;
  const roastDateEl = root.querySelector('#bt-bag-roast-date') as HTMLInputElement;
  const notesEl = root.querySelector('#bt-bag-notes') as HTMLInputElement;
  const elevMEl = root.querySelector('#bt-bag-elev-m') as HTMLInputElement;
  const varietalEl = root.querySelector('#bt-bag-varietal') as HTMLInputElement;
  const weightEl = root.querySelector('#bt-bag-weight') as HTMLInputElement;
  const priceEl = root.querySelector('#bt-bag-price') as HTMLInputElement;
  const blendSwitchEl = root.querySelector('[data-entry-blend]') as HTMLButtonElement;
  const frozenSwitchEl = root.querySelector('[data-entry-frozen]') as HTMLButtonElement;
  const errorEl = root.querySelector('[data-entry-error]') as HTMLElement;
  const frontFieldsEl = root.querySelector('[data-bag-front-fields]') as HTMLElement;
  const drawerBtn = root.querySelector('[data-lab-drawer-btn]') as HTMLButtonElement;
  const bagFlipLabelEl = root.querySelector('[data-bag-flip-label]') as HTMLElement;
  const drawerEl = root.querySelector('[data-lab-drawer]') as HTMLElement;
  const primaryLabelEl = root.querySelector('[data-entry-primary-label]') as HTMLElement;
  const saveOnlyBtn = root.querySelector('[data-save-only]') as HTMLButtonElement;
  const cancelEditBtn = root.querySelector('[data-cancel-edit]') as HTMLButtonElement;
  const resetBtn = root.querySelector('[data-entry-reset]') as HTMLButtonElement;

  const bagPreviewEl = root.querySelector('[data-bag-preview]') as HTMLElement;
  const previewSpecBadgeEl = root.querySelector('[data-preview-spec-badge]') as HTMLElement;
  const previewMetaEl = root.querySelector('[data-preview-meta]') as HTMLElement;
  const previewNotesEl = root.querySelector('[data-preview-notes]') as HTMLElement;
  const procMoreBtn = root.querySelector('[data-proc-more]') as HTMLButtonElement;

  const setMoreProcessOpen = (open: boolean): void => {
    moreProcessOpen = open;
    procMoreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    procMoreBtn.textContent = open ? 'Less' : '+ More';
    root.querySelectorAll<HTMLElement>('[data-extra-proc]').forEach((el) => {
      el.classList.toggle('kp-hidden', !open);
    });
  };

  const updateBagPreview = (): void => {
    bagPreviewEl.dataset.bagRoast = selectedRoast;
    const posterTone =
      selectedProcess === 'natural' ||
      selectedProcess === 'honey' ||
      selectedProcess === 'co_ferment'
        ? 'terracotta'
        : selectedProcess === 'anaerobic' ||
            selectedProcess === 'thermal_shock' ||
            selectedProcess === 'carbonic' ||
            selectedProcess === 'wet_hulled'
          ? 'slate'
          : 'forest';
    bagPreviewEl.dataset.bagPoster = posterTone;
    const origin = originEl.value.trim();
    const roastLabel = selectedRoast === 'unknown' ? 'Roast unset' : formatRoastLabel(selectedRoast);
    const procLabel = formatProcessLabel(selectedProcess) || 'Craft process';
    const weightRaw = weightEl.value.trim();
    const priceRaw = priceEl.value.trim();

    const badgeParts = [roastLabel];
    if (weightRaw && Number.isFinite(Number(weightRaw)) && Number(weightRaw) > 0) {
      badgeParts.push(`${Math.round(Number(weightRaw))}g`);
    }
    if (priceRaw && Number.isFinite(Number(priceRaw)) && Number(priceRaw) >= 0) {
      const p = Number(priceRaw);
      badgeParts.push(Number.isInteger(p) ? `$${p}` : `$${p.toFixed(2)}`);
    }
    previewSpecBadgeEl.textContent = badgeParts.join(' · ');

    previewMetaEl.textContent = [origin || 'Origin optional', procLabel].filter(Boolean).join(' · ');

    const parsedNotes = normalizeBagNotes(undefined, notesEl.value, 5);
    previewNotesEl.innerHTML =
      parsedNotes.length > 0
        ? escapeHtml(parsedNotes.join(' · '))
        : '<span class="kp-hint" style="font-size:0.8125rem;">Add tasting notes below to stamp them on this bag</span>';
  };

  const syncTabUi = (forceShowForm = false): void => {
    const isEditing = editingBag !== null;
    headingEl.textContent = isEditing ? 'Edit Coffee' : 'Add a Coffee';
    subEl.textContent = isEditing
      ? `Updating ${editingBag?.roaster ? `${editingBag.roaster} · ` : ''}${editingBag?.name ?? ''}`
      : '';
    subEl.classList.toggle('kp-hidden', !isEditing);
    modeTrackEl.classList.toggle('kp-hidden', isEditing);
    primaryLabelEl.textContent = isEditing ? 'Save Changes' : 'Save & Pick Brewer';
    saveOnlyBtn.classList.toggle('kp-hidden', isEditing);
    cancelEditBtn.classList.toggle('kp-hidden', !isEditing);
    resetBtn.classList.toggle('kp-hidden', isEditing);

    root.querySelectorAll<HTMLElement>('[data-entry-tab]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.entryTab === entryTab ? 'true' : 'false');
    });
    aiPaneEl.classList.toggle('kp-hidden', isEditing || entryTab !== 'ai');
    editAiWrapEl.classList.toggle('kp-hidden', !isEditing);
    form.classList.toggle('kp-hidden', !isEditing && entryTab !== 'manual' && !forceShowForm);
  };

  const syncRoastUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-entry-roast]').forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.entryRoast === selectedRoast ? 'true' : 'false',
      );
    });
    const unkBtn = root.querySelector<HTMLElement>('[data-roast-unknown]');
    if (unkBtn) {
      unkBtn.setAttribute('aria-pressed', selectedRoast === 'unknown' ? 'true' : 'false');
      unkBtn.classList.toggle('kp-ticket--selected', selectedRoast === 'unknown');
    }
    updateBagPreview();
  };

  const syncProcessUi = (): void => {
    if (!PRIMARY_PROCESS_IDS.has(selectedProcess)) {
      setMoreProcessOpen(true);
    }
    root.querySelectorAll<HTMLElement>('[data-entry-process]').forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.entryProcess === selectedProcess ? 'true' : 'false',
      );
    });
    updateBagPreview();
  };

  const syncExtraControlsUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-entry-elev-class]').forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.entryElevClass === selectedElevClass ? 'true' : 'false',
      );
    });
    root.querySelectorAll<HTMLElement>('[data-entry-species]').forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.entrySpecies === selectedSpecies ? 'true' : 'false',
      );
    });
    root.querySelectorAll<HTMLElement>('[data-entry-decaf]').forEach((btn) => {
      btn.setAttribute(
        'aria-pressed',
        btn.dataset.entryDecaf === selectedDecaf ? 'true' : 'false',
      );
    });
    blendSwitchEl.setAttribute('aria-checked', isBlend ? 'true' : 'false');
    frozenSwitchEl.setAttribute('aria-checked', isFrozen ? 'true' : 'false');
  };

  const setLabDrawer = (open: boolean): void => {
    labDrawerOpen = open;
    drawerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    bagPreviewEl.dataset.bagFlipped = open ? 'true' : 'false';
    bagFlipLabelEl.textContent = open ? 'Bag Front ↺' : 'Flip Specs ↻';
    frontFieldsEl.classList.toggle('kp-hidden', open);
    drawerEl.classList.toggle('kp-hidden', !open);
  };

  const setEditAiDrawer = (open: boolean): void => {
    editAiOpen = open;
    editAiToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    editAiBodyEl.classList.toggle('kp-hidden', !open);
    if (open) editAiPasteEl.focus();
  };

  const refreshPromptPreview = (): string => {
    const prompt = actions.onGenerateAiPrompt({
      coffeeName: nameEl.value.trim() || undefined,
      roaster: roasterEl.value.trim() || undefined,
      mode: nameEl.value.trim() ? 'name_lookup' : 'either',
    });
    aiPromptBox.value = prompt;
    return prompt;
  };

  const populateFormFromBag = (bag: Partial<CoffeeBag>): boolean => {
    if (bag.name !== undefined) nameEl.value = bag.name;
    if (bag.roaster !== undefined) roasterEl.value = bag.roaster;
    if (bag.origin !== undefined) originEl.value = bag.origin === 'unknown' ? '' : bag.origin;
    if (bag.roastDate !== undefined) roastDateEl.value = bag.roastDate ? bag.roastDate.slice(0, 10) : '';
    if (bag.bagNotesRaw || (bag.bagNotes && bag.bagNotes.length > 0)) {
      notesEl.value = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 10).join(', ');
    }
    if (bag.roastLevel) {
      selectedRoast = bag.roastLevel;
      syncRoastUi();
    }
    if (bag.process) {
      selectedProcess = bag.process;
      syncProcessUi();
    }

    let touchedLab = false;
    if (typeof bag.elevationM === 'number' && Number.isFinite(bag.elevationM)) {
      elevMEl.value = String(Math.round(bag.elevationM));
      touchedLab = true;
    }
    if (bag.elevationClass && bag.elevationClass !== 'unknown') {
      selectedElevClass = bag.elevationClass;
      touchedLab = true;
    } else if (bag.elevationClass === 'unknown') {
      selectedElevClass = 'unknown';
    }
    if (bag.varietal) {
      varietalEl.value = bag.varietal;
      touchedLab = true;
    }
    if (bag.species) selectedSpecies = bag.species;
    if (bag.decaf) {
      selectedDecaf = bag.decafProcess && bag.decafProcess !== 'none' ? bag.decafProcess : 'unknown';
      touchedLab = true;
    } else if (bag.decaf === false) {
      selectedDecaf = 'none';
    }
    if (typeof bag.blend === 'boolean') isBlend = bag.blend;
    if (typeof bag.isFrozen === 'boolean') isFrozen = bag.isFrozen;
    if (typeof bag.bagWeightG === 'number' && Number.isFinite(bag.bagWeightG)) {
      weightEl.value = String(bag.bagWeightG);
      touchedLab = true;
    }
    if (typeof bag.price === 'number' && Number.isFinite(bag.price)) {
      priceEl.value = String(bag.price);
      touchedLab = true;
    }
    syncExtraControlsUi();
    updateBagPreview();
    return touchedLab;
  };

  const clearInvalidHighlights = (): void => {
    for (const el of [nameEl, elevMEl, weightEl, priceEl, roastDateEl]) {
      el.classList.remove('kp-input--invalid');
      el.removeAttribute('aria-invalid');
    }
  };

  const resetManualFieldsOnly = (): void => {
    form.reset();
    clearInvalidHighlights();
    errorEl.classList.add('kp-hidden');
    selectedRoast = 'medium_light';
    selectedProcess = 'washed';
    setMoreProcessOpen(false);
    selectedElevClass = 'unknown';
    selectedSpecies = 'arabica';
    selectedDecaf = 'none';
    isBlend = false;
    isFrozen = false;
    syncRoastUi();
    syncProcessUi();
    syncExtraControlsUi();
  };

  const applyParsedBag = (result: AiCoffeeParseResult): void => {
    // Prevent prior bag's elevation/varietal/frozen/price from bleeding into a newly parsed bag
    resetManualFieldsOnly();
    setLabDrawer(false);
    lastParseResult = result;
    const touchedLab = populateFormFromBag(result.bag);
    if (touchedLab) setLabDrawer(true);

    if (result.parsedFields.length > 0) {
      entryBeanjaminEl.src = './art/beanjamin/celebrate.png';
      aiParseBtn.classList.remove('bt-btn--terracotta');
      aiParseBtn.classList.add('bt-btn--clay');
      form.classList.remove('kp-hidden');

      const summaryChips: string[] = [];
      const b = result.bag;
      if (b.origin && b.origin.trim().toLowerCase() !== 'unknown') {
        summaryChips.push(`Origin: ${b.origin.trim()}`);
      }
      if (typeof b.elevationM === 'number' && Number.isFinite(b.elevationM)) {
        summaryChips.push(`Elevation: ${Math.round(b.elevationM)} m`);
      } else if (b.elevationClass && b.elevationClass !== 'unknown') {
        summaryChips.push(`Elevation: ${b.elevationClass.replace('_', ' ')}`);
      }
      if (b.process && b.process !== 'unknown') {
        summaryChips.push(`Process: ${formatProcessLabel(b.process) || b.process}`);
      }
      if (b.varietal && b.varietal.trim()) {
        summaryChips.push(`Varietal: ${b.varietal.trim()}`);
      }
      const parsedNotes = normalizeBagNotes(b.bagNotes, b.bagNotesRaw, 3);
      if (parsedNotes.length > 0) {
        summaryChips.push(`Notes: ${parsedNotes.join(', ')}`);
      }

      const missingHtml =
        result.missingRecommendedFields.length > 0
          ? `<span class="kp-hint" style="font-size:0.8125rem;">Optional to fill in: ${escapeHtml(result.missingRecommendedFields.join(', '))}</span>`
          : '';

      aiFeedbackEl.innerHTML = `
        <div class="bt-ai-result-card" data-ai-result-summary="1">
          <div class="bt-row bt-row--between">
            <span class="kp-ticket kp-ticket--matcha">Auto-filled ${result.parsedFields.length} ${result.parsedFields.length === 1 ? 'field' : 'fields'} (${escapeHtml(result.confidence)} confidence)</span>
            <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-ai-review-scroll="1">
              <span>Review &amp; Pick Brewer</span>
              ${renderUiIcon('chevronRight', { size: 16 })}
            </button>
          </div>
          ${
            summaryChips.length > 0
              ? `<div class="bt-ai-result-card__chips">${summaryChips.map((c) => `<span class="kp-ticket">${escapeHtml(c)}</span>`).join('')}</div>`
              : ''
          }
          ${missingHtml}
        </div>
      `;
      requestAnimationFrame(() => {
        bagPreviewEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    } else {
      entryBeanjaminEl.src = './art/beanjamin/think.png';
      aiParseBtn.classList.add('bt-btn--terracotta');
      aiParseBtn.classList.remove('bt-btn--clay');
      aiFeedbackEl.innerHTML =
        '<span class="kp-ticket kp-ticket--berry">Could not parse bag fields. Check pasted text or enter manually.</span>';
    }
  };

  const buildBagFromForm = (): CoffeeBag | null => {
    clearInvalidHighlights();
    const check = validateCoffeeEntryInputs({
      nameEl,
      elevMEl,
      weightEl,
      priceEl,
      roastDateEl,
    });

    if (!check.ok) {
      for (const fid of check.invalidFieldIds) {
        const badEl = root.querySelector<HTMLElement>(`#${fid}`);
        if (badEl) {
          badEl.classList.add('kp-input--invalid');
          badEl.setAttribute('aria-invalid', 'true');
        }
      }
      if (
        check.invalidFieldIds.includes('bt-bag-elev-m') ||
        check.invalidFieldIds.includes('bt-bag-weight') ||
        check.invalidFieldIds.includes('bt-bag-price')
      ) {
        setLabDrawer(true);
      }
      errorEl.textContent = check.errors.join(' ');
      errorEl.classList.remove('kp-hidden');
      errorEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      if (check.firstFieldId) {
        root.querySelector<HTMLElement>(`#${check.firstFieldId}`)?.focus();
      }
      return null;
    }
    errorEl.classList.add('kp-hidden');

    const nowIso = new Date().toISOString();
    const base = editingBag;
    const id = base ? base.id : createCoffeeId();
    const coffeeId = base ? base.coffeeId : id;
    const isDecaf = selectedDecaf !== 'none';
    const notesRaw = notesEl.value.trim();
    const elevMNum = elevMEl.value.trim() ? Number(elevMEl.value) : undefined;
    const weightNum = weightEl.value.trim() ? Number(weightEl.value) : undefined;
    const priceNum = priceEl.value.trim() ? Number(priceEl.value) : undefined;

    return {
      ...base,
      id,
      coffeeId,
      name: nameEl.value.trim(),
      roaster: roasterEl.value.trim(),
      origin: originEl.value.trim() || 'unknown',
      varietal: varietalEl.value.trim() || undefined,
      species: selectedSpecies || 'arabica',
      blend: isBlend,
      roastLevel: selectedRoast,
      process: selectedProcess,
      decaf: isDecaf,
      decafProcess: isDecaf ? selectedDecaf : 'none',
      elevationClass: selectedElevClass || 'unknown',
      elevationM: Number.isFinite(elevMNum) ? elevMNum : undefined,
      roastDate: roastDateEl.value.trim() || undefined,
      bagNotes: normalizeBagNotes(undefined, notesRaw, 10),
      bagNotesRaw: notesRaw || undefined,
      bagWeightG: Number.isFinite(weightNum) ? weightNum : undefined,
      price: Number.isFinite(priceNum) ? priceNum : undefined,
      currency: base?.currency ?? 'USD',
      isFrozen,
      createdAt: base?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
  };

  const mergeParsedBagIntoEdit = (result: AiCoffeeParseResult): void => {
    if (result.parsedFields.length === 0) {
      editAiFeedbackEl.innerHTML =
        '<span class="kp-ticket kp-ticket--berry">Could not parse bag fields. Check pasted text and try again.</span>';
      return;
    }

    const parsedSet = new Set(result.parsedFields.map((f) => f.toLowerCase()));
    const b = result.bag;
    const patch: Partial<CoffeeBag> = {};

    if (b.name && b.name.trim() && (parsedSet.has('name') || parsedSet.has('coffee'))) {
      patch.name = b.name.trim();
    }
    if (b.roaster && b.roaster.trim()) patch.roaster = b.roaster.trim();
    if (b.origin && b.origin.trim() && b.origin.trim().toLowerCase() !== 'unknown') {
      patch.origin = b.origin.trim();
    }
    if (b.roastDate && b.roastDate.trim()) patch.roastDate = b.roastDate.trim();
    if (b.bagNotesRaw || (b.bagNotes && b.bagNotes.length > 0)) {
      patch.bagNotes = b.bagNotes;
      patch.bagNotesRaw = b.bagNotesRaw;
    }
    if (b.roastLevel && b.roastLevel !== 'unknown') patch.roastLevel = b.roastLevel;
    if (b.process && b.process !== 'unknown') patch.process = b.process;
    if (typeof b.elevationM === 'number' && Number.isFinite(b.elevationM)) {
      patch.elevationM = b.elevationM;
    }
    if (b.elevationClass && b.elevationClass !== 'unknown') patch.elevationClass = b.elevationClass;
    if (b.varietal && b.varietal.trim()) patch.varietal = b.varietal.trim();
    if (b.species && b.species !== 'unknown' && parsedSet.has('species')) patch.species = b.species;
    if (b.decaf) {
      patch.decaf = true;
      if (b.decafProcess) patch.decafProcess = b.decafProcess;
    }
    if (parsedSet.has('blend') && typeof b.blend === 'boolean') patch.blend = b.blend;
    if (parsedSet.has('frozen') && typeof b.isFrozen === 'boolean') patch.isFrozen = b.isFrozen;
    if (typeof b.bagWeightG === 'number' && Number.isFinite(b.bagWeightG)) {
      patch.bagWeightG = b.bagWeightG;
    }
    if (typeof b.price === 'number' && Number.isFinite(b.price)) {
      patch.price = b.price;
    }

    const touchedLab = populateFormFromBag(patch);
    if (touchedLab) setLabDrawer(true);
    editAiFeedbackEl.innerHTML = `<span class="kp-ticket kp-ticket--matcha">Merged ${result.parsedFields.length} ${result.parsedFields.length === 1 ? 'field' : 'fields'}. Review below and tap Save Changes.</span>`;
    requestAnimationFrame(() => {
      bagPreviewEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
  };

  const resetForm = (): void => {
    editingBag = null;
    lastParseResult = null;
    aiPasteEl.value = '';
    aiFeedbackEl.innerHTML = '';
    editAiPasteEl.value = '';
    editAiFeedbackEl.innerHTML = '';
    editAiCopyStatusEl.textContent = '';
    setEditAiDrawer(false);
    aiParseBtn.classList.add('bt-btn--terracotta');
    aiParseBtn.classList.remove('bt-btn--clay');
    entryBeanjaminEl.src = './art/beanjamin/wave.png';
    resetManualFieldsOnly();
    setLabDrawer(false);
    syncTabUi(false);
    refreshPromptPreview();
  };

  const startEditing = (bag: CoffeeBag): void => {
    lastParseResult = null;
    aiPasteEl.value = '';
    aiFeedbackEl.innerHTML = '';
    editAiPasteEl.value = '';
    editAiFeedbackEl.innerHTML = '';
    editAiCopyStatusEl.textContent = '';
    setEditAiDrawer(false);
    aiParseBtn.classList.add('bt-btn--terracotta');
    aiParseBtn.classList.remove('bt-btn--clay');
    entryBeanjaminEl.src = './art/beanjamin/wave.png';
    resetManualFieldsOnly();
    editingBag = bag;
    entryTab = 'manual';
    const touchedLab = populateFormFromBag(bag);
    setLabDrawer(touchedLab);
    syncTabUi(true);
    nameEl.focus();
  };

  const clearEditing = (): void => {
    if (editingBag) {
      resetForm();
    }
  };

  const onSubmit = (ev: Event): void => {
    ev.preventDefault();
    const bag = buildBagFromForm();
    if (!bag) return;
    if (editingBag && actions.onUpdateCoffee) {
      actions.onUpdateCoffee(bag);
      resetForm();
      actions.onNavigate('gear');
      return;
    }
    actions.onSaveCoffee(bag, true);
    resetForm();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>('[data-entry-tab]');
    if (tabBtn && (tabBtn.dataset.entryTab === 'ai' || tabBtn.dataset.entryTab === 'manual')) {
      entryTab = tabBtn.dataset.entryTab;
      syncTabUi(Boolean(lastParseResult && lastParseResult.parsedFields.length > 0));
      return;
    }

    if (target.closest('[data-cancel-edit]')) {
      resetForm();
      actions.onNavigate('gear');
      return;
    }

    if (target.closest('[data-ai-preview-toggle]')) {
      promptPreviewOpen = !promptPreviewOpen;
      aiPromptToggleBtn.setAttribute('aria-expanded', promptPreviewOpen ? 'true' : 'false');
      aiPromptWrap.classList.toggle('kp-hidden', !promptPreviewOpen);
      if (promptPreviewOpen) refreshPromptPreview();
      return;
    }

    if (target.closest('[data-ai-copy]')) {
      const prompt = refreshPromptPreview();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(prompt).then(
          () => {
            aiCopyStatus.textContent = 'Copied! Paste into any AI, then paste the reply below.';
          },
          () => {
            promptPreviewOpen = true;
            aiPromptWrap.classList.remove('kp-hidden');
            aiPromptBox.select();
            aiCopyStatus.textContent = 'Prompt ready below. Select and copy.';
          },
        );
      } else {
        promptPreviewOpen = true;
        aiPromptWrap.classList.remove('kp-hidden');
        aiPromptBox.select();
        aiCopyStatus.textContent = 'Prompt ready below. Press Ctrl+C.';
      }
      return;
    }

    if (target.closest('[data-ai-parse]')) {
      const raw = aiPasteEl.value.trim();
      if (!raw) {
        aiFeedbackEl.innerHTML =
          '<span class="kp-ticket">Paste an AI reply or bag text first.</span>';
        aiPasteEl.focus();
        return;
      }
      const parsed = actions.onParseAiReply(raw);
      applyParsedBag(parsed);
      return;
    }

    if (target.closest('[data-ai-clear-paste]')) {
      aiPasteEl.value = '';
      aiFeedbackEl.innerHTML = '';
      aiParseBtn.classList.add('bt-btn--terracotta');
      aiParseBtn.classList.remove('bt-btn--clay');
      entryBeanjaminEl.src = './art/beanjamin/wave.png';
      return;
    }

    if (target.closest('[data-ai-review-scroll]')) {
      form.classList.remove('kp-hidden');
      bagPreviewEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      const targetFocus = nameEl.value.trim()
        ? root.querySelector<HTMLElement>('[data-entry-primary-btn]')
        : nameEl;
      targetFocus?.focus();
      return;
    }

    if (target.closest('[data-edit-ai-toggle]')) {
      setEditAiDrawer(!editAiOpen);
      return;
    }

    if (target.closest('[data-edit-ai-copy]')) {
      const prompt = refreshPromptPreview();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(prompt).then(
          () => {
            editAiCopyStatusEl.textContent = 'Copied! Paste into any AI, then paste reply below.';
          },
          () => {
            editAiCopyStatusEl.textContent = 'Clipboard blocked. Copy from the AI Bag Lookup tab.';
          },
        );
      } else {
        editAiCopyStatusEl.textContent = 'Prompt generated for this coffee.';
      }
      return;
    }

    if (target.closest('[data-edit-ai-parse]')) {
      const raw = editAiPasteEl.value.trim();
      if (!raw) {
        editAiFeedbackEl.innerHTML =
          '<span class="kp-ticket">Paste an AI reply or bag text first.</span>';
        editAiPasteEl.focus();
        return;
      }
      const parsed = actions.onParseAiReply(raw);
      mergeParsedBagIntoEdit(parsed);
      return;
    }

    if (target.closest('[data-edit-ai-clear]')) {
      editAiPasteEl.value = '';
      editAiFeedbackEl.innerHTML = '';
      return;
    }

    const roastBtn = target.closest<HTMLElement>('[data-entry-roast]');
    if (roastBtn && roastBtn.dataset.entryRoast) {
      selectedRoast = roastBtn.dataset.entryRoast as RoastLevel;
      syncRoastUi();
      return;
    }

    if (target.closest('[data-roast-unknown]')) {
      selectedRoast = 'unknown';
      syncRoastUi();
      return;
    }

    if (target.closest('[data-proc-more]')) {
      setMoreProcessOpen(!moreProcessOpen);
      return;
    }

    const procBtn = target.closest<HTMLElement>('[data-entry-process]');
    if (procBtn && procBtn.dataset.entryProcess) {
      selectedProcess = procBtn.dataset.entryProcess as ProcessMethod;
      syncProcessUi();
      return;
    }

    const elevBtn = target.closest<HTMLElement>('[data-entry-elev-class]');
    if (elevBtn && elevBtn.dataset.entryElevClass) {
      selectedElevClass = elevBtn.dataset.entryElevClass as ElevationClass;
      syncExtraControlsUi();
      return;
    }

    const specBtn = target.closest<HTMLElement>('[data-entry-species]');
    if (specBtn && specBtn.dataset.entrySpecies) {
      selectedSpecies = specBtn.dataset.entrySpecies as CoffeeSpecies;
      syncExtraControlsUi();
      return;
    }

    const decafBtn = target.closest<HTMLElement>('[data-entry-decaf]');
    if (decafBtn && decafBtn.dataset.entryDecaf) {
      selectedDecaf = decafBtn.dataset.entryDecaf as DecafProcess;
      syncExtraControlsUi();
      return;
    }

    if (target.closest('[data-entry-blend]')) {
      isBlend = !isBlend;
      syncExtraControlsUi();
      return;
    }

    if (target.closest('[data-entry-frozen]')) {
      isFrozen = !isFrozen;
      syncExtraControlsUi();
      return;
    }

    if (target.closest('[data-lab-drawer-btn]')) {
      setLabDrawer(!labDrawerOpen);
      return;
    }

    if (target.closest('[data-save-only]')) {
      const bag = buildBagFromForm();
      if (!bag) return;
      actions.onSaveCoffee(bag, false);
      resetForm();
      return;
    }

    if (target.closest('[data-entry-reset]')) {
      resetForm();
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && !errorEl.classList.contains('kp-hidden')) {
      errorEl.classList.add('kp-hidden');
      return;
    }
    const target = ev.target as HTMLElement | null;
    if (!target?.closest('[data-entry-roast]')) return;
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    ev.preventDefault();
    const curIdx = ROAST_STEPS.findIndex((s) => s.id === selectedRoast);
    const base = curIdx < 0 ? 1 : curIdx;
    const nextIdx =
      (base + (ev.key === 'ArrowRight' ? 1 : -1) + ROAST_STEPS.length) % ROAST_STEPS.length;
    selectedRoast = ROAST_STEPS[nextIdx].id;
    syncRoastUi();
    root.querySelector<HTMLElement>(`[data-entry-roast="${selectedRoast}"]`)?.focus();
  };

  const onFormFieldInput = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (target?.classList.contains('kp-input--invalid')) {
      target.classList.remove('kp-input--invalid');
      target.removeAttribute('aria-invalid');
    }
    updateBagPreview();
  };

  const onAiPasteInput = (): void => {
    aiParseBtn.classList.add('bt-btn--terracotta');
    aiParseBtn.classList.remove('bt-btn--clay');
  };

  syncExtraControlsUi();
  updateBagPreview();

  aiPasteEl.addEventListener('input', onAiPasteInput);
  form.addEventListener('input', onFormFieldInput);
  form.addEventListener('submit', onSubmit);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  let lastRoasterListKey = '';
  let lastCoffeeListKey = '';

  const update = (vm: UiViewModel): void => {
    const roasters = [
      ...new Set(vm.coffees.map((c) => c.roaster.trim()).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b));
    const rKey = roasters.join('|');
    if (rKey !== lastRoasterListKey) {
      lastRoasterListKey = rKey;
      roasterDatalistEl.innerHTML = roasters
        .map((r) => `<option value="${escapeHtml(r)}"></option>`)
        .join('');
    }
    const coffeeNames = [
      ...new Set(vm.coffees.map((c) => c.name.trim()).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b));
    const cKey = coffeeNames.join('|');
    if (cKey !== lastCoffeeListKey) {
      lastCoffeeListKey = cKey;
      coffeeDatalistEl.innerHTML = coffeeNames
        .map((n) => `<option value="${escapeHtml(n)}"></option>`)
        .join('');
    }
    if (!aiPromptBox.value && vm.aiGeneratedPrompt) {
      aiPromptBox.value = vm.aiGeneratedPrompt;
    } else if (!aiPromptBox.value) {
      refreshPromptPreview();
    }
  };

  return {
    element: root,
    update,
    startEditing,
    clearEditing,
    dispose(): void {
      aiPasteEl.removeEventListener('input', onAiPasteInput);
      form.removeEventListener('input', onFormFieldInput);
      form.removeEventListener('submit', onSubmit);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
