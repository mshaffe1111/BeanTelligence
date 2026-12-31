/**
 * BeanTelligence — Screen 5: Cup & Rate (`cupping`)
 *  - Reusable 190-coffee-proof `CoffeePickerDropdown` at the very top
 *  - Mode 1: Quick Taste (15s) — Single-row 5-star half-star touch bar,
 *    Make Again sliding track, interactive draggable 2D Tactile Taste Balance Pad
 *    (Sour <-> Bitter vs Thin <-> Heavy -> live Dial-In diagnosis!), and bag notes.
 *  - Mode 2: Full SCA / CVA Affective Cupping — Symmetrical SVG FlavorWheel,
 *    1-9 graduated verniers, cooling shift, defects, optional TDS/EY%.
 */

import type {
  CoffeeBag,
  CoolingShift,
  DialInSymptomId,
  MakeAgainChoice,
} from '../../core/contracts.ts';
import { solveRefractometerExtraction } from '../../core/index.ts';
import { createCoffeePickerDropdown } from '../components/CoffeePickerDropdown.ts';
import { createFlavorWheel } from '../components/FlavorWheel.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type {
  SaveTastingApplyMode,
  ScreenController,
  UiActions,
  UiCuppingSubmission,
  UiViewModel,
} from '../types.ts';
import {
  computeCvaTotalScore,
  escapeHtml,
  formatRatio,
  formatTemp,
  normalizeBagNotes,
} from '../utils/formatters.ts';
import {
  renderScaScoreArcGaugeSvg,
  renderSensoryTargetReticleSvg,
} from '../utils/tactileInstruments.ts';
import {
  buildGoldRecipeSharePayload,
  computeBlindPalateMatch,
  decodeGoldRecipeShareCode,
  encodeGoldRecipeShareCode,
  renderGoldRecipeTradingCardPng,
  renderRoasteryFoilSealSvg,
} from '../utils/sprint15Instruments.ts';
import { mapTastePadToDialIn } from '../utils/uiCraftHelpers.ts';

type CupMode = 'quick' | 'cva';

const CVA_FIELDS = [
  { key: 'fragrance', label: 'Fragrance (Dry)' },
  { key: 'aroma', label: 'Aroma (Wet)' },
  { key: 'flavor', label: 'Flavor' },
  { key: 'aftertaste', label: 'Aftertaste' },
  { key: 'acidity', label: 'Acidity' },
  { key: 'sweetness', label: 'Sweetness' },
  { key: 'body', label: 'Mouthfeel / Body' },
  { key: 'overall', label: 'Overall Impression' },
] as const;

type CvaKey = (typeof CVA_FIELDS)[number]['key'];

const FALLBACK_QUICK_FLAVORS = [
  'Berry',
  'Citrus',
  'Floral',
  'Stone Fruit',
  'Caramel',
  'Dark Chocolate',
  'Toasted Nut',
  'Honey',
];

const QUICK_SYMPTOM_CHIPS: ReadonlyArray<{
  readonly id: DialInSymptomId;
  readonly label: string;
  readonly padX: number;
  readonly padY: number;
  readonly fallbackFix: string;
}> = [
  {
    id: 'great',
    label: 'Nailed It! (Lock Gold)',
    padX: 0,
    padY: 0,
    fallbackFix: 'Right in the sweet spot. Lock this recipe as your Gold Cup for this bag.',
  },
  {
    id: 'sour',
    label: 'Too Sour',
    padX: -0.75,
    padY: 0,
    fallbackFix: 'Grind 1 to 2 clicks finer and add +2°F water heat to boost sweetness.',
  },
  {
    id: 'bitter',
    label: 'Too Bitter',
    padX: 0.75,
    padY: 0,
    fallbackFix: 'Grind 1 to 2 clicks coarser and drop water temp -2°F for a smoother finish.',
  },
  {
    id: 'thin',
    label: 'Weak & Watery',
    padX: 0,
    padY: -0.75,
    fallbackFix: 'Tighten ratio slightly (more coffee or less water) and grind a touch finer.',
  },
  {
    id: 'strong',
    label: 'Heavy & Muddy',
    padX: 0,
    padY: 0.75,
    fallbackFix: 'Open up ratio slightly (more water) and grind coarser for cleaner clarity.',
  },
  {
    id: 'astringent',
    label: 'Dry / Astringent',
    padX: 0.55,
    padY: -0.35,
    fallbackFix: 'Grind coarser and pour more gently dead-center to prevent channeling.',
  },
  {
    id: 'hollow',
    label: 'Flat / Hollow',
    padX: -0.35,
    padY: -0.55,
    fallbackFix: 'Bump water heat +2°F and tighten grind 1 click finer to wake up sweetness and finish.',
  },
];

export function createCuppingReviewScreen(
  actions: UiActions,
  onEditCoffee?: (bag: CoffeeBag) => void,
): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'cupping';
  root.setAttribute('aria-label', 'Cup and Rate Your Coffee');

  let mode: CupMode = 'quick';
  let ratingStars = 4;
  let makeAgain: MakeAgainChoice = 'yes';
  let padX = 0;
  let padY = 0;
  let padDragging = false;
  let quickSymptom: DialInSymptomId | '' = 'great';
  let selectedFlavors: string[] = [];
  const cvaScores: Record<CvaKey, number> = {
    fragrance: 7,
    aroma: 7,
    flavor: 7,
    aftertaste: 7,
    acidity: 7,
    sweetness: 7,
    body: 7,
    overall: 7,
  };
  let defectDeduction = 0;
  const cooling: { acidity?: CoolingShift; sweetness?: CoolingShift; bitterness?: CoolingShift } = {
    acidity: 'same',
    sweetness: 'same',
    bitterness: 'same',
  };
  let activeCoffeeId = '';
  let lastActiveCoffeeId = '';
  let lastCoffeeNoteKey = '';
  let setupEditOpen = false;
  let setupOverrideDirty = false;
  let latestCupVm: UiViewModel | null = null;
  let lastSyncedHwTds: number | null = null;

  const coffeePicker = createCoffeePickerDropdown({
    label: 'Which coffee are you tasting?',
    compact: true,
    onSelectCoffee: (coffeeId) => actions.onSelectCoffee(coffeeId, 'cupping'),
    onAddNewCoffee: () => actions.onNavigate('entry'),
    onEditCoffee,
    onToggleBagFinished: actions.onToggleBagFinished
      ? (coffeeId) => actions.onToggleBagFinished?.(coffeeId)
      : undefined,
    onDeleteCoffee: actions.onDeleteCoffee
      ? (coffeeId) => actions.onDeleteCoffee?.(coffeeId)
      : undefined,
  });

  const wheel = createFlavorWheel({
    initialSelected: [],
    onChange: (notes) => {
      selectedFlavors = notes;
      syncQuickFlavorTickets();
    },
  });

  root.innerHTML = `
    <div class="bt-screen-head">
      <div class="bt-screen-head__copy">
        <h1>Taste + Tune Next Cup</h1>
      </div>
      <div class="bt-sliding-track" role="group" aria-label="Taste mode">
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="quick" aria-pressed="true">Quick Taste</button>
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="cva" aria-pressed="false">Full SCA Cupping</button>
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="dial" aria-pressed="false">Dial-In Trail</button>
      </div>
    </div>

    <div data-cup-picker-slot="1"></div>

    <div class="bt-taste-setup-wrap">
      <button type="button" id="bt-taste-setup-pill" class="bt-taste-setup-pill bt-tnum" data-taste-setup-toggle="1" aria-expanded="false">
        <span class="bt-taste-setup-pill__summary" data-taste-setup-summary="1">V60 &middot; Medium-Fine &middot; 18g / 288g &middot; 201&deg;F &middot; 03:10</span>
        <span class="bt-taste-setup-pill__cta" data-taste-setup-cta="1">Edit Setup &#9662;</span>
      </button>
      <div class="bt-taste-setup-drawer kp-hidden" data-taste-setup-drawer="1">
        <div class="bt-taste-setup-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-method">Brewer</label>
            <input id="bt-cup-ov-method" class="kp-input" type="text" placeholder="e.g. V60, Kalita" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-grind">Grind Setting</label>
            <input id="bt-cup-ov-grind" class="kp-input" type="text" placeholder="e.g. Click 21" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-dose">Dose (g)</label>
            <input id="bt-cup-ov-dose" class="kp-input bt-tnum" type="number" min="4" max="150" step="0.1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-water">Water (g)</label>
            <input id="bt-cup-ov-water" class="kp-input bt-tnum" type="number" min="20" max="2000" step="1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-temp">Temp (&deg;F)</label>
            <input id="bt-cup-ov-temp" class="kp-input bt-tnum" type="number" min="40" max="214" step="1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ov-time">Time (sec)</label>
            <input id="bt-cup-ov-time" class="kp-input bt-tnum" type="number" min="15" max="1800" step="5" />
          </div>
        </div>
      </div>
    </div>

    <div class="bt-cupping-quick-grid" data-pane-quick="1">
      <div class="bt-taste-unified-card bt-stack bt-cq-rating">
        <div class="kp-field">
          <div class="bt-row bt-row--between">
            <span class="kp-label">1. Overall Cup Rating</span>
            <span class="kp-ticket kp-tnum" data-star-readout="1">4.0 / 5.0 &middot; tap again for &half;</span>
          </div>
          <div class="bt-star-track" role="group" aria-label="5-star rating. Tap the same star twice for a half star." data-star-track="1"></div>
        </div>

        <div class="kp-field bt-taste-section-sep">
          <span class="kp-label">2. How Did It Taste? (1-Tap Diagnosis)</span>
          <div class="bt-quick-symptom-grid" role="group" aria-label="Quick taste diagnosis">
            ${QUICK_SYMPTOM_CHIPS.map(
              (chip) =>
                `<button type="button" class="bt-quick-sym-btn ${chip.id === 'great' ? 'bt-quick-sym-btn--gold' : ''}" data-quick-sym="${chip.id}" aria-pressed="${chip.id === 'great' ? 'true' : 'false'}">${escapeHtml(chip.label)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="bt-inline-fix-card bt-inline-fix-card--flat" data-cup-inline-fix="1" aria-live="polite">
          <div class="bt-inline-fix-card__head">
            <img src="./art/beanjamin/celebrate.png" class="bt-bean-companion bt-bean-companion--sm" data-inline-fix-bean="1" alt="Beanjamin" width="48" height="48" decoding="async" />
            <div class="bt-inline-fix-card__copy">
              <strong data-inline-fix-title="1">Balanced &amp; Sweet</strong>
              <p class="kp-hint" data-inline-fix-desc="1">Right in the sweet spot. Lock this recipe as your Gold Cup for this bag.</p>
            </div>
          </div>
          <div class="bt-inline-fix-card__deltas bt-tnum kp-hidden" data-inline-fix-deltas="1"></div>
          <div class="bt-taste-cta-row">
            <button type="button" id="bt-taste-save-and-fix" class="bt-btn bt-btn--sprout bt-taste-cta-primary" data-cup-save-mode="auto">
              ${renderUiIcon('starFilled', { size: 17 })}
              <span data-inline-fix-cta="1">Save &amp; Lock Gold Recipe</span>
            </button>
            <button type="button" class="bt-btn bt-btn--clay bt-btn--compact bt-taste-cta-secondary" data-cup-save-mode="save_only">
              <span>Save Only</span>
            </button>
          </div>
          <div class="bt-gold-share-trigger-row">
            <button type="button" id="bt-taste-gold-share-toggle" class="bt-quiet-link" data-taste-gold-share-toggle="1" aria-expanded="false">Share Gold Recipe Card / Import Recipe Code &#9662;</button>
          </div>
          <div id="bt-taste-gold-share-panel" class="bt-gold-share-panel kp-hidden" data-taste-gold-share-panel="1">
            <div class="bt-gold-share-panel__preview" data-taste-card-preview="1"></div>
            <div class="bt-gold-share-panel__actions">
              <button type="button" id="bt-taste-download-card" class="bt-btn bt-btn--compact bt-btn--forest" data-taste-download-card="1">
                ${renderUiIcon('downloadSave', { size: 16 })}
                <span>Download Gold Card PNG</span>
              </button>
              <button type="button" id="bt-taste-copy-btgold" class="bt-btn bt-btn--compact bt-btn--clay" data-taste-copy-btgold="1">
                ${renderUiIcon('copy', { size: 16 })}
                <span>Copy Recipe Code</span>
              </button>
            </div>
            <div class="bt-gold-share-panel__import">
              <label class="kp-sr-only" for="bt-taste-btgold-input">Paste a friend's recipe code</label>
              <input id="bt-taste-btgold-input" class="kp-input bt-tnum" type="text" placeholder="Paste friend's BTGOLD1:... code to translate to your grinder" />
              <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-taste-import-btgold="1">
                <span>Translate &rarr;</span>
              </button>
            </div>
            <p class="kp-hint bt-tnum kp-hidden" data-taste-share-status="1" role="status"></p>
          </div>
        </div>

        <div class="kp-field bt-taste-section-sep">
          <div class="bt-row bt-row--between" style="gap:8px;align-items:center;">
            <span class="kp-label">3. Flavors You Tasted (1-Tap)</span>
            <button type="button" id="bt-taste-blind-toggle" class="bt-blind-toggle-btn" data-taste-blind-toggle="1" aria-pressed="false">
              <span>Blind Taste Challenge</span>
            </button>
          </div>
          <div id="bt-taste-foil-box" class="bt-blind-foil-box kp-hidden" data-taste-foil-box="1">
            <div class="bt-blind-foil-box__seal" data-taste-foil-seal="1"></div>
            <div class="bt-blind-foil-box__actions">
              <button type="button" id="bt-taste-peel-foil" class="bt-btn bt-btn--compact bt-btn--terracotta" data-taste-peel-foil="1">
                <span>Peel Foil &amp; Check Palate Match</span>
              </button>
            </div>
            <div class="bt-blind-match-result kp-hidden" data-taste-foil-result="1" role="status" aria-live="polite"></div>
          </div>
          <div class="bt-row bt-quick-flavors-row" data-quick-flavors="1"></div>
        </div>

        <div class="bt-salami-lesson">
          <button type="button" id="bt-taste-salami-toggle" class="bt-quiet-link" data-taste-salami-toggle="1" aria-expanded="false">3-Cup Salami Split-Pour Mini-Lesson (Train Your Palate) &#9662;</button>
          <div class="bt-salami-lesson__body kp-hidden" data-taste-salami-body="1">
            <p class="kp-hint">Swap your mug twice mid-brew to taste extraction stages side by side:</p>
            <div class="bt-salami-steps">
              <div class="bt-salami-step"><strong>Cup 1 (First 30%):</strong> Intense bright acidity, salty edge, syrupy aroma.</div>
              <div class="bt-salami-step"><strong>Cup 2 (Middle 40%):</strong> Peak natural sweetness, ripe fruit, silky body.</div>
              <div class="bt-salami-step"><strong>Cup 3 (Final 30%):</strong> Light tea-like finish, then dry/bitter tannins if over-extracted.</div>
            </div>
          </div>
        </div>

        <div class="kp-field">
          <label class="kp-sr-only" for="bt-cup-quick-note">Quick tasting note</label>
          <input id="bt-cup-quick-note" class="kp-input" type="text" placeholder="Quick tasting note (optional)..." />
        </div>
      </div>

      <div class="kp-panel bt-stack bt-taste-pad-wrap bt-cq-pad">
        <div class="bt-row bt-row--between" style="flex-wrap:nowrap;">
          <span class="kp-label">Taste Balance (Drag)</span>
          <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-pad-center="1">Center</button>
        </div>
        <div class="bt-taste-pad-frame">
          <span class="bt-taste-pad__outer-label bt-taste-pad__outer-label--top">Heavy</span>
          <span class="bt-taste-pad__outer-label bt-taste-pad__outer-label--left">Sour</span>
          <div class="bt-taste-pad" data-taste-pad="1" tabindex="0" role="slider" aria-label="2D Taste Balance Pad: Left Sour, Right Bitter, Top Heavy, Bottom Light. Use arrow keys or drag." aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" aria-valuetext="Balanced and Sweet">
            ${renderSensoryTargetReticleSvg()}
            <div class="bt-taste-pad__puck" data-taste-puck="1" style="left:50%;top:50%;"></div>
          </div>
          <span class="bt-taste-pad__outer-label bt-taste-pad__outer-label--right">Bitter</span>
          <span class="bt-taste-pad__outer-label bt-taste-pad__outer-label--bottom">Light</span>
        </div>
        <div class="bt-taste-pad__readout" aria-live="polite">
          <img src="./art/beanjamin/celebrate.png" class="bt-bean-companion bt-bean-companion--lg" data-cup-beanjamin="1" alt="Beanjamin" width="82" height="82" decoding="async" />
          <div style="min-width:0;flex:1;">
            <div class="bt-row bt-row--between" style="gap:6px;">
              <span class="kp-hint" style="font-size:0.8125rem;">Beanjamin's sensory read</span>
              <span class="bt-gold-stamp" data-cup-gold-stamp="1">${renderUiIcon('starFilled', { size: 12 })} GOLD CUP</span>
            </div>
            <strong style="display:block;font-family:var(--font-display);font-size:1.15rem;color:var(--accent-sprout-ink);" data-pad-label="1">Balanced &amp; Sweet</strong>
            <p class="kp-hint" data-pad-hint="1">Right in the center. Ready to lock as a Gold recipe.</p>
          </div>
        </div>
      </div>

      <div class="kp-panel bt-stack bt-cq-flavors">
        <div class="kp-field">
          <span class="kp-label">Would you brew this cup again?</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Make again">
            <button type="button" class="bt-sliding-track__opt" data-make-again="yes" aria-pressed="true">Yes, love it</button>
            <button type="button" class="bt-sliding-track__opt" data-make-again="maybe" aria-pressed="false">Tweak it</button>
            <button type="button" class="bt-sliding-track__opt" data-make-again="no" aria-pressed="false">Not for me</button>
          </div>
        </div>

        <div class="bt-cup-prior-strip kp-hidden" data-cup-prior-strip="1" aria-label="Prior tasting notes and best cup"></div>
      </div>
    </div>

    <div class="bt-cupping-grid kp-hidden" data-pane-cva="1">
      <div class="kp-panel bt-stack">
        <div class="bt-cva-score-flag">
          <div class="bt-cva-score-flag__copy">
            <img src="./art/beanjamin/celebrate.png" class="bt-bean-companion" data-cva-beanjamin="1" alt="Beanjamin" width="64" height="64" decoding="async" />
            <div style="min-width:0;flex:1;">
              <strong style="color:var(--ink-white);font-family:var(--font-display);font-size:1.1rem;">SCA / CVA Affective Meter</strong>
              <p class="bt-cva-score-flag__sub" data-cva-tier-hint="1">1 = dislike · 5 = neutral · 9 = love</p>
              <span class="kp-sr-only" data-cva-total="1" aria-live="polite">89.50</span>
            </div>
          </div>
          <div class="bt-cva-arc-host" data-cva-arc-gauge="1">${renderScaScoreArcGaugeSvg(89.5)}</div>
        </div>

        <div class="bt-stack" data-cva-verniers="1">
          ${CVA_FIELDS.map(
            (f) => `
              <div class="kp-vernier">
                <div class="kp-vernier__header">
                  <label class="kp-label" for="bt-cva-${f.key}">${f.label}</label>
                  <span class="kp-vernier__value kp-tnum" data-cva-val="${f.key}">7 / 9</span>
                </div>
                <input id="bt-cva-${f.key}" class="kp-vernier__range" type="range" min="1" max="9" step="1" value="7" aria-valuetext="7 out of 9" data-cva-slider="${f.key}" />
                <div class="kp-vernier__ticks kp-tnum" aria-hidden="true">
                  <span class="kp-vernier__tick">1</span>
                  <span class="kp-vernier__tick">3</span>
                  <span class="kp-vernier__tick">5</span>
                  <span class="kp-vernier__tick">7</span>
                  <span class="kp-vernier__tick">9</span>
                </div>
              </div>
            `,
          ).join('')}
        </div>

        <hr class="kp-divider" />

        <div class="bt-form-grid">
          <div class="kp-field">
            <span class="kp-label">As Cup Cooled (Sweetness)</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Cooling sweetness shift">
              <button type="button" class="bt-sliding-track__opt" data-cool-sweet="better" aria-pressed="false">Better</button>
              <button type="button" class="bt-sliding-track__opt" data-cool-sweet="same" aria-pressed="true">Same</button>
              <button type="button" class="bt-sliding-track__opt" data-cool-sweet="faded" aria-pressed="false">Faded</button>
            </div>
          </div>
          <div class="kp-field">
            <span class="kp-label">Cup Defects</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Defect deduction">
              <button type="button" class="bt-sliding-track__opt" data-defect-deduct="0" aria-pressed="true">Clean (0)</button>
              <button type="button" class="bt-sliding-track__opt" data-defect-deduct="2" aria-pressed="false">Taint (-2)</button>
              <button type="button" class="bt-sliding-track__opt" data-defect-deduct="4" aria-pressed="false">Fault (-4)</button>
            </div>
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-tds">Measured TDS % (optional)</label>
            <input id="bt-cup-tds" class="kp-input kp-tnum" type="number" min="0.4" max="20" step="0.01" placeholder="e.g. 1.36" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-cup-ey">Measured EY % (optional)</label>
            <input id="bt-cup-ey" class="kp-input kp-tnum" type="number" min="8" max="30" step="0.1" placeholder="e.g. 19.8" />
          </div>
        </div>
        <div class="bt-difluid-row">
          <button type="button" id="bt-cupping-read-difluid" class="bt-btn bt-btn--compact bt-btn--clay" data-cup-difluid="real">
            ${renderUiIcon('refractometerPrism', { size: 16 })}
            <span>Read DiFluid R2</span>
          </button>
          <button type="button" id="bt-cupping-sample-difluid" class="bt-btn bt-btn--compact bt-btn--mist" data-cup-difluid="dry">
            <span>Sample R2 (Dry-Run)</span>
          </button>
        </div>
      </div>

      <div class="kp-panel bt-stack">
        <div class="bt-row bt-row--between">
          <h2>Interactive Flavor Wheel</h2>
          ${renderUiIcon('flavorWheel', { size: 22 })}
        </div>
        <div data-wheel-slot="1"></div>
      </div>
    </div>

    <div class="kp-panel bt-stack">
      <div class="kp-field">
        <label class="kp-label" for="bt-cup-notes">Tasting Notes</label>
        <textarea id="bt-cup-notes" class="kp-textarea" style="min-height:84px;" placeholder="What stood out hot vs. warm? Sweetness, florals, finish..."></textarea>
      </div>
      <div class="bt-row">
        <button type="button" class="bt-btn bt-btn--terracotta kp-btn--lg" data-cup-save="dial">
          ${renderUiIcon('dialIn', { size: 20 })}
          <span>Save &amp; Perfect Next Cup</span>
        </button>
        <button type="button" class="bt-btn kp-btn--lg" data-cup-save="stay">
          ${renderUiIcon('check', { size: 18 })}
          <span>Save Tasting</span>
        </button>
      </div>
    </div>

    <div class="bt-stack bt-stack--sm" data-cup-past-wrap="1">
      <button type="button" class="bt-drawer-toggle" data-cup-past-toggle="1" aria-expanded="false">
        <span data-cup-past-heading="1">Past Tastings &amp; Notes (0)</span>
        ${renderUiIcon('chevronDown', { size: 18 })}
      </button>
      <div class="kp-panel kp-panel--compact bt-stack bt-stack--sm kp-hidden" data-cup-past-body="1"></div>
    </div>
  `;

  const pickerSlot = root.querySelector('[data-cup-picker-slot]') as HTMLElement;
  pickerSlot.appendChild(coffeePicker.element);

  const paneQuick = root.querySelector('[data-pane-quick]') as HTMLElement;
  const paneCva = root.querySelector('[data-pane-cva]') as HTMLElement;
  const starReadoutEl = root.querySelector('[data-star-readout]') as HTMLElement;
  const starTrackEl = root.querySelector('[data-star-track]') as HTMLElement;
  const padEl = root.querySelector('[data-taste-pad]') as HTMLElement;
  const puckEl = root.querySelector('[data-taste-puck]') as HTMLElement;
  const cupBeanjaminEl = root.querySelector('[data-cup-beanjamin]') as HTMLImageElement;
  const cupGoldStampEl = root.querySelector('[data-cup-gold-stamp]') as HTMLElement;
  const padLabelEl = root.querySelector('[data-pad-label]') as HTMLElement;
  const padHintEl = root.querySelector('[data-pad-hint]') as HTMLElement;
  const inlineFixBeanEl = root.querySelector('[data-inline-fix-bean]') as HTMLImageElement;
  const inlineFixTitleEl = root.querySelector('[data-inline-fix-title]') as HTMLElement;
  const inlineFixDescEl = root.querySelector('[data-inline-fix-desc]') as HTMLElement;
  const inlineFixDeltasEl = root.querySelector('[data-inline-fix-deltas]') as HTMLElement;
  const inlineFixBtnEl = root.querySelector('#bt-taste-save-and-fix') as HTMLButtonElement;
  const inlineFixCtaEl = root.querySelector('[data-inline-fix-cta]') as HTMLElement;
  const quickFlavorsEl = root.querySelector('[data-quick-flavors]') as HTMLElement;
  const blindToggleBtn = root.querySelector('[data-taste-blind-toggle]') as HTMLButtonElement;
  const foilBoxEl = root.querySelector('[data-taste-foil-box]') as HTMLElement;
  const foilSealEl = root.querySelector('[data-taste-foil-seal]') as HTMLElement;
  const peelFoilBtn = root.querySelector('[data-taste-peel-foil]') as HTMLButtonElement;
  const foilResultEl = root.querySelector('[data-taste-foil-result]') as HTMLElement;
  const salamiToggleBtn = root.querySelector('[data-taste-salami-toggle]') as HTMLButtonElement;
  const salamiBodyEl = root.querySelector('[data-taste-salami-body]') as HTMLElement;
  const goldShareToggleBtn = root.querySelector('[data-taste-gold-share-toggle]') as HTMLButtonElement;
  const goldSharePanelEl = root.querySelector('[data-taste-gold-share-panel]') as HTMLElement;
  const cardPreviewEl = root.querySelector('[data-taste-card-preview]') as HTMLElement;
  const btGoldInputEl = root.querySelector('#bt-taste-btgold-input') as HTMLInputElement;
  const shareStatusEl = root.querySelector('[data-taste-share-status]') as HTMLElement;

  let blindMode = false;
  let foilPeeled = false;
  let salamiOpen = false;
  let goldShareOpen = false;

  const getActiveRoasterNotes = (): string[] => {
    const activeBag = latestCupVm?.coffees.find(
      (c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId,
    );
    return activeBag ? normalizeBagNotes(activeBag.bagNotes, activeBag.bagNotesRaw, 6) : [];
  };

  const syncBlindFoilUi = (): void => {
    blindToggleBtn.setAttribute('aria-pressed', blindMode ? 'true' : 'false');
    foilBoxEl.classList.toggle('kp-hidden', !blindMode);
    if (!blindMode) return;
    const roasterNotes = getActiveRoasterNotes();
    foilSealEl.innerHTML = renderRoasteryFoilSealSvg(foilPeeled, roasterNotes);
    peelFoilBtn.textContent = foilPeeled ? 'Reseal Gold Foil' : 'Peel Foil & Check Palate Match';
    if (foilPeeled) {
      const match = computeBlindPalateMatch(selectedFlavors, roasterNotes);
      foilResultEl.classList.remove('kp-hidden');
      foilResultEl.innerHTML = `<strong>${escapeHtml(match.headline)}</strong><span>${escapeHtml(match.detail)}</span>`;
    } else {
      foilResultEl.classList.add('kp-hidden');
      foilResultEl.innerHTML = '';
    }
  };
  const cvaTotalEl = root.querySelector('[data-cva-total]') as HTMLElement;
  const cvaArcGaugeEl = root.querySelector('[data-cva-arc-gauge]') as HTMLElement;
  const cvaBeanjaminEl = root.querySelector('[data-cva-beanjamin]') as HTMLImageElement;
  const cvaTierHintEl = root.querySelector('[data-cva-tier-hint]') as HTMLElement;
  const wheelSlot = root.querySelector('[data-wheel-slot]') as HTMLElement;
  const tdsInput = root.querySelector('#bt-cup-tds') as HTMLInputElement;
  const eyInput = root.querySelector('#bt-cup-ey') as HTMLInputElement;
  const quickNoteInput = root.querySelector('#bt-cup-quick-note') as HTMLInputElement;
  const notesInput = root.querySelector('#bt-cup-notes') as HTMLTextAreaElement;
  const setupToggleBtn = root.querySelector('[data-taste-setup-toggle]') as HTMLButtonElement;
  const setupSummaryEl = root.querySelector('[data-taste-setup-summary]') as HTMLElement;
  const setupCtaEl = root.querySelector('[data-taste-setup-cta]') as HTMLElement;
  const setupDrawerEl = root.querySelector('[data-taste-setup-drawer]') as HTMLElement;
  const ovMethodInput = root.querySelector('#bt-cup-ov-method') as HTMLInputElement;
  const ovGrindInput = root.querySelector('#bt-cup-ov-grind') as HTMLInputElement;
  const ovDoseInput = root.querySelector('#bt-cup-ov-dose') as HTMLInputElement;
  const ovWaterInput = root.querySelector('#bt-cup-ov-water') as HTMLInputElement;
  const ovTempInput = root.querySelector('#bt-cup-ov-temp') as HTMLInputElement;
  const ovTimeInput = root.querySelector('#bt-cup-ov-time') as HTMLInputElement;
  const pastToggleBtn = root.querySelector('[data-cup-past-toggle]') as HTMLButtonElement;
  const pastHeadingEl = root.querySelector('[data-cup-past-heading]') as HTMLElement;
  const pastBodyEl = root.querySelector('[data-cup-past-body]') as HTMLElement;
  const priorStripEl = root.querySelector('[data-cup-prior-strip]') as HTMLElement;
  let pastOpen = false;

  wheelSlot.appendChild(wheel.element);

  let availableQuickFlavors: string[] = [...FALLBACK_QUICK_FLAVORS];

  const renderStars = (): void => {
    starReadoutEl.textContent = `${ratingStars.toFixed(1)} / 5.0 · tap again for ½`;
    starTrackEl.innerHTML = [1, 2, 3, 4, 5]
      .map((n) => {
        const isFull = ratingStars >= n;
        const isHalf = !isFull && ratingStars >= n - 0.5;
        const iconId = isFull ? 'starFilled' : isHalf ? 'starHalf' : 'starEmpty';
        return `
          <button type="button" class="bt-star-btn ${isFull || isHalf ? 'is-lit' : ''}" data-star-index="${n}" aria-label="Rate ${n} ${n === 1 ? 'star' : 'stars'}" aria-pressed="${Math.ceil(ratingStars) === n ? 'true' : 'false'}">
            ${renderUiIcon(iconId, { size: 22 })}
            <span class="bt-tnum">${n}</span>
          </button>
        `;
      })
      .join('');
  };

  const syncInlineFixPreview = (): void => {
    const sym = (quickSymptom || 'great') as DialInSymptomId;
    const chipMeta = QUICK_SYMPTOM_CHIPS.find((c) => c.id === sym) ?? QUICK_SYMPTOM_CHIPS[0];
    const isGold = sym === 'great';
    root.querySelectorAll<HTMLElement>('[data-quick-sym]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.quickSym === sym ? 'true' : 'false');
    });

    const vm = latestCupVm;
    const advice = vm?.dialInAdvice && vm.dialInAdvice.symptom === sym ? vm.dialInAdvice : null;
    const cur = vm?.activeRecipe;
    const next = vm?.nextRecipePreview;

    inlineFixBeanEl.src = isGold ? './art/beanjamin/celebrate.png' : './art/beanjamin/think.png';
    inlineFixTitleEl.textContent = advice
      ? advice.symptomLabel
      : isGold
        ? 'Balanced & Sweet · Ready to Lock Gold'
        : `Next-Brew Fix for ${chipMeta.label}`;
    inlineFixDescEl.textContent = advice ? advice.plainSummary : chipMeta.fallbackFix;

    const deltaParts: string[] = [];
    if (!isGold && advice && cur) {
      const d = advice.nextBrewDeltas;
      if (d.grindDeltaUm !== 0) {
        const afterGrind = next
          ? next.grinderSettingLabel
          : `${d.grindDeltaUm < 0 ? 'Finer' : 'Coarser'} (${d.grindDeltaUm > 0 ? '+' : ''}${d.grindDeltaUm} µm)`;
        deltaParts.push(`Grind: ${cur.grinderSettingLabel} → ${afterGrind}`);
      }
      if (d.tempDeltaF !== 0) {
        const beforeT = formatTemp(cur.tempF, cur.tempC, vm.tempUnit);
        const afterT = next
          ? formatTemp(next.tempF, next.tempC, vm.tempUnit)
          : `${d.tempDeltaF > 0 ? '+' : ''}${d.tempDeltaF}°F`;
        deltaParts.push(`Temp: ${beforeT} → ${afterT}`);
      }
      if (Math.abs(d.ratioDelta) > 0.01) {
        const afterR = next
          ? formatRatio(next.ratio)
          : `${d.ratioDelta > 0 ? '+' : ''}${d.ratioDelta.toFixed(1)}`;
        deltaParts.push(`Ratio: ${formatRatio(cur.ratio)} → ${afterR}`);
      }
    }
    if (deltaParts.length > 0) {
      inlineFixDeltasEl.textContent = deltaParts.join(' · ');
      inlineFixDeltasEl.classList.remove('kp-hidden');
    } else {
      inlineFixDeltasEl.textContent = '';
      inlineFixDeltasEl.classList.add('kp-hidden');
    }

    inlineFixBtnEl.classList.toggle('bt-btn--sprout', isGold);
    inlineFixBtnEl.classList.toggle('bt-btn--terracotta', !isGold);
    inlineFixCtaEl.textContent = isGold
      ? 'Save & Lock Gold Recipe'
      : 'Save Taste & Apply Fix';
  };

  const syncPadUi = (notifySymptom: boolean, explicitSymptom?: DialInSymptomId): void => {
    const leftPct = ((padX + 1) / 2) * 100;
    const topPct = ((1 - padY) / 2) * 100;
    puckEl.style.left = `${leftPct.toFixed(1)}%`;
    puckEl.style.top = `${topPct.toFixed(1)}%`;

    const mapped = mapTastePadToDialIn(padX, padY);
    quickSymptom = explicitSymptom ?? mapped.symptom;
    padLabelEl.textContent = mapped.label;
    padLabelEl.style.color =
      quickSymptom === 'great' ? 'var(--accent-sprout-ink)' : 'var(--accent-terracotta-ink)';
    cupBeanjaminEl.src =
      quickSymptom === 'great' ? './art/beanjamin/celebrate.png' : './art/beanjamin/think.png';
    cupGoldStampEl.classList.toggle('kp-hidden', quickSymptom !== 'great');
    padHintEl.textContent = mapped.hint;
    padEl.setAttribute('aria-valuenow', String(Math.round(padX * 100)));
    padEl.setAttribute('aria-valuetext', mapped.label);
    if (notifySymptom) {
      actions.onSelectDialInSymptom(quickSymptom);
    }
    syncInlineFixPreview();
  };

  const updatePadFromPointer = (ev: PointerEvent): void => {
    const rect = padEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((ev.clientY - rect.top) / rect.height) * 2;
    padX = Math.max(-1, Math.min(1, Number(nx.toFixed(2))));
    padY = Math.max(-1, Math.min(1, Number(ny.toFixed(2))));
    syncPadUi(true);
  };

  const syncQuickFlavorTickets = (): void => {
    const list =
      blindMode && !foilPeeled
        ? [...FALLBACK_QUICK_FLAVORS, 'Tropical', 'Spiced']
        : availableQuickFlavors;
    quickFlavorsEl.innerHTML = list
      .map((note) => {
        const picked = selectedFlavors.includes(note);
        return `<button type="button" class="kp-ticket kp-ticket--btn bt-flavor-chip ${picked ? 'kp-ticket--selected' : ''}" data-quick-flavor="${escapeHtml(note)}" aria-pressed="${picked ? 'true' : 'false'}">${escapeHtml(note)}</button>`;
      })
      .join('');
    syncBlindFoilUi();
  };

  const refreshCvaTotal = (): void => {
    const score = computeCvaTotalScore({
      ...cvaScores,
      defectDeduction,
    });
    cvaTotalEl.textContent = score.toFixed(2);
    cvaArcGaugeEl.innerHTML = renderScaScoreArcGaugeSvg(score);
    cvaBeanjaminEl.src =
      score >= 85
        ? './art/beanjamin/celebrate.png'
        : score >= 80
          ? './art/beanjamin/mug.png'
          : './art/beanjamin/think.png';
    cvaTierHintEl.textContent =
      score >= 90
        ? 'Presidential specialty lot · 1 to 9 scale'
        : score >= 85
          ? 'Excellent specialty lot · 1 to 9 scale'
          : score >= 80
            ? 'Very good specialty cup · 1 to 9 scale'
            : 'Commercial band · dial in grind or ratio';
  };

  const syncModeUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-cup-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.cupMode === mode ? 'true' : 'false');
    });
    paneQuick.classList.toggle('kp-hidden', mode !== 'quick');
    paneCva.classList.toggle('kp-hidden', mode !== 'cva');
  };

  const syncSetupSummaryPill = (): void => {
    const vm = latestCupVm;
    const rec = vm?.activeRecipe;
    const snap =
      vm?.lastCompletedBrewSetup &&
      vm.lastCompletedBrewSetup.coffeeId === vm.activeCoffeeId
        ? vm.lastCompletedBrewSetup
        : null;
    const methodObj = vm?.brewMethods.find((m) => m.id === vm.activeMethodId);
    const methodName =
      ovMethodInput.value.trim() ||
      snap?.methodName ||
      methodObj?.shortName ||
      vm?.activeMethodId ||
      'V60';
    const grindText =
      ovGrindInput.value.trim() || snap?.grindSetting || rec?.grinderSettingLabel || 'Medium';
    const doseNum = ovDoseInput.value.trim()
      ? Number(ovDoseInput.value)
      : snap?.doseG ?? rec?.doseG ?? 18;
    const waterNum = ovWaterInput.value.trim()
      ? Number(ovWaterInput.value)
      : snap?.waterG ?? rec?.waterG ?? 288;
    const tempFNum = ovTempInput.value.trim()
      ? Number(ovTempInput.value)
      : snap?.tempF ?? rec?.tempF ?? 201;
    const timeSNum = ovTimeInput.value.trim()
      ? Number(ovTimeInput.value)
      : snap && snap.elapsedS > 0
        ? snap.elapsedS
        : vm && vm.timer.elapsedS > 10
          ? vm.timer.elapsedS
          : rec?.totalTimeS ?? 190;
    const tempDisplay =
      vm?.tempUnit === 'C'
        ? `${Math.round(!setupOverrideDirty && snap ? snap.tempC : ((tempFNum - 32) * 5) / 9)}°C`
        : `${Math.round(tempFNum)}°F`;
    const mins = Math.floor(Math.round(timeSNum) / 60);
    const secs = String(Math.round(timeSNum) % 60).padStart(2, '0');
    setupSummaryEl.textContent = `${methodName} · ${grindText} · ${Number(doseNum).toFixed(1)}/${Math.round(waterNum)}g · ${tempDisplay} · ${mins}:${secs}`;
    setupCtaEl.textContent = setupEditOpen ? 'Done ▴' : 'Edit ▾';
  };

  const buildSubmission = (goToDialInAfter: boolean): UiCuppingSubmission => {
    const totalScore = computeCvaTotalScore({ ...cvaScores, defectDeduction });
    const tdsNum = tdsInput.value.trim() ? Number(tdsInput.value) : undefined;
    const eyNum = eyInput.value.trim() ? Number(eyInput.value) : undefined;
    const combinedNote = notesInput.value.trim() || quickNoteInput.value.trim();

    const ovDose = ovDoseInput.value.trim() ? Number(ovDoseInput.value) : undefined;
    const ovWater = ovWaterInput.value.trim() ? Number(ovWaterInput.value) : undefined;
    const ovTemp = ovTempInput.value.trim() ? Number(ovTempInput.value) : undefined;
    const ovTime = ovTimeInput.value.trim() ? Number(ovTimeInput.value) : undefined;
    const setupOverride = setupOverrideDirty
      ? {
          brewMethod: ovMethodInput.value.trim() || undefined,
          grindSetting: ovGrindInput.value.trim() || undefined,
          doseG: typeof ovDose === 'number' && Number.isFinite(ovDose) ? ovDose : undefined,
          waterG: typeof ovWater === 'number' && Number.isFinite(ovWater) ? ovWater : undefined,
          tempF: typeof ovTemp === 'number' && Number.isFinite(ovTemp) ? ovTemp : undefined,
          brewTimeS: typeof ovTime === 'number' && Number.isFinite(ovTime) ? ovTime : undefined,
        }
      : undefined;

    const mappedArea: UiCuppingSubmission['quickAreas'] = {
      taste: ratingStars >= 4 ? 'good' : ratingStars >= 2.5 ? 'okay' : 'notgood',
      acidity: padX < -0.35 ? 'notgood' : 'good',
      sweetness: Math.hypot(padX, padY) < 0.35 ? 'good' : 'okay',
      body: Math.abs(padY) > 0.45 ? 'notgood' : 'good',
    };

    return {
      scoreKind: mode === 'cva' ? 'cva_affective' : 'quick',
      coffeeId: activeCoffeeId,
      ratingStars,
      makeAgain,
      quickAreas: mappedArea,
      flavorsLiked: [...selectedFlavors],
      flavorsNotLiked: [],
      symptom: quickSymptom,
      padXY: [padX, padY],
      cva:
        mode === 'cva'
          ? {
              ...cvaScores,
              defectDeduction,
              totalScore,
              cooling: { ...cooling },
              intensities: { padXY: [padX, padY] },
              flavorWords: {
                fragranceAroma: [],
                flavor: [...selectedFlavors],
                aftertaste: [],
                acidity: [],
                body: [],
              },
            }
          : undefined,
      cooling: { ...cooling },
      measuredTdsPct: Number.isFinite(tdsNum) ? tdsNum : undefined,
      measuredEyPct: Number.isFinite(eyNum) ? eyNum : undefined,
      generalNotes: combinedNote,
      goToDialInAfter,
      setupOverride,
    };
  };

  const submit = (goToDialInAfter: boolean): void => {
    actions.onSaveTasting(buildSubmission(goToDialInAfter));
    // BT-050: Clear written notes right after saving so they never carry over into the next tasting
    notesInput.value = '';
    quickNoteInput.value = '';
    setupOverrideDirty = false;
  };

  const submitWithFixMode = (applyMode: SaveTastingApplyMode): void => {
    if (applyMode === 'save_and_lock_gold') {
      actions.onPlayPassportStampThud?.();
    }
    const sub = buildSubmission(applyMode === 'save_and_dial');
    if (actions.onSaveTastingAndApplyDialIn) {
      actions.onSaveTastingAndApplyDialIn(sub, applyMode);
    } else {
      actions.onSaveTasting(sub);
      if (applyMode === 'save_and_lock_gold') {
        actions.onLockGoldRecipe();
      } else if (applyMode === 'save_and_dial' && quickSymptom) {
        actions.onApplyDialIn(quickSymptom);
      }
    }
    notesInput.value = '';
    quickNoteInput.value = '';
    setupOverrideDirty = false;
  };

  const resetCuppingDraftState = (): void => {
    ratingStars = 4;
    makeAgain = 'yes';
    padX = 0;
    padY = 0;
    quickSymptom = 'great';
    selectedFlavors = [];
    wheel.setSelected([]);
    for (const f of CVA_FIELDS) {
      cvaScores[f.key] = 7;
      const slider = root.querySelector<HTMLInputElement>(`[data-cva-slider="${f.key}"]`);
      if (slider) {
        slider.value = '7';
        slider.setAttribute('aria-valuetext', '7 out of 9');
      }
      const readout = root.querySelector(`[data-cva-val="${f.key}"]`);
      if (readout) readout.textContent = '7 / 9';
    }
    defectDeduction = 0;
    cooling.acidity = 'same';
    cooling.sweetness = 'same';
    cooling.bitterness = 'same';
    tdsInput.value = '';
    eyInput.value = '';
    notesInput.value = '';
    quickNoteInput.value = '';
    setupOverrideDirty = false;

    root.querySelectorAll<HTMLElement>('[data-make-again]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.makeAgain === 'yes' ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-cool-sweet]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.coolSweet === 'same' ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-defect-deduct]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.defectDeduct === '0' ? 'true' : 'false');
    });

    renderStars();
    syncPadUi(false);
    syncQuickFlavorTickets();
    refreshCvaTotal();
  };

  const onInput = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!target) return;
    if (target.id === 'bt-cup-quick-note') {
      notesInput.value = target.value;
      return;
    }
    if (target.id === 'bt-cup-notes') {
      quickNoteInput.value = target.value;
      return;
    }
    if (target.id.startsWith('bt-cup-ov-')) {
      setupOverrideDirty = true;
      syncSetupSummaryPill();
      return;
    }
    const cvaKey = target.dataset.cvaSlider as CvaKey | undefined;
    if (cvaKey && cvaKey in cvaScores) {
      const val = Number(target.value);
      cvaScores[cvaKey] = val;
      target.setAttribute('aria-valuetext', `${val} out of 9`);
      const readout = root.querySelector(`[data-cva-val="${cvaKey}"]`);
      if (readout) readout.textContent = `${val} / 9`;
      refreshCvaTotal();
    }
  };

  const onPadPointerDown = (ev: PointerEvent): void => {
    padDragging = true;
    padEl.setPointerCapture?.(ev.pointerId);
    updatePadFromPointer(ev);
  };

  const onPadPointerMove = (ev: PointerEvent): void => {
    if (!padDragging) return;
    updatePadFromPointer(ev);
  };

  const onPadPointerUp = (): void => {
    padDragging = false;
  };

  const onPadKeyDown = (ev: KeyboardEvent): void => {
    const step = 0.2;
    if (ev.key === 'ArrowLeft') padX = Math.max(-1, Number((padX - step).toFixed(2)));
    else if (ev.key === 'ArrowRight') padX = Math.min(1, Number((padX + step).toFixed(2)));
    else if (ev.key === 'ArrowUp') padY = Math.min(1, Number((padY + step).toFixed(2)));
    else if (ev.key === 'ArrowDown') padY = Math.max(-1, Number((padY - step).toFixed(2)));
    else return;
    ev.preventDefault();
    syncPadUi(true);
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-taste-blind-toggle]')) {
      blindMode = !blindMode;
      foilPeeled = false;
      actions.onPlayCardstockFlipRustle?.();
      syncQuickFlavorTickets();
      return;
    }

    if (target.closest('[data-taste-peel-foil]')) {
      foilPeeled = !foilPeeled;
      actions.onPlayCardstockFlipRustle?.();
      syncQuickFlavorTickets();
      return;
    }

    if (target.closest('[data-taste-salami-toggle]')) {
      salamiOpen = !salamiOpen;
      salamiToggleBtn.setAttribute('aria-expanded', salamiOpen ? 'true' : 'false');
      salamiBodyEl.classList.toggle('kp-hidden', !salamiOpen);
      return;
    }

    if (target.closest('[data-taste-gold-share-toggle]')) {
      goldShareOpen = !goldShareOpen;
      goldShareToggleBtn.setAttribute('aria-expanded', goldShareOpen ? 'true' : 'false');
      goldSharePanelEl.classList.toggle('kp-hidden', !goldShareOpen);
      if (goldShareOpen && latestCupVm) {
        const bag = latestCupVm.coffees.find((c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId) ?? null;
        const methodObj = latestCupVm.brewMethods.find((m) => m.id === latestCupVm?.activeMethodId);
        const payload = buildGoldRecipeSharePayload(
          bag,
          latestCupVm.activeRecipe,
          methodObj?.name ?? latestCupVm.activeMethodId,
          `${ratingStars.toFixed(ratingStars % 1 === 0 ? 0 : 1)} / 5 Gold`,
        );
        const { dataUrl } = renderGoldRecipeTradingCardPng(payload, bag, latestCupVm.tempUnit);
        if (dataUrl) {
          cardPreviewEl.classList.remove('kp-hidden');
          cardPreviewEl.innerHTML = `<img src="${dataUrl}" class="bt-gold-card-thumb" alt="Live Gold Recipe Trading Card preview" width="270" height="338" />`;
        }
      }
      return;
    }

    if (target.closest('[data-taste-download-card]') && latestCupVm) {
      const bag = latestCupVm.coffees.find((c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId) ?? null;
      const methodObj = latestCupVm.brewMethods.find((m) => m.id === latestCupVm?.activeMethodId);
      const payload = buildGoldRecipeSharePayload(
        bag,
        latestCupVm.activeRecipe,
        methodObj?.name ?? latestCupVm.activeMethodId,
        `${ratingStars.toFixed(ratingStars % 1 === 0 ? 0 : 1)} / 5 Gold`,
      );
      const { dataUrl, filename } = renderGoldRecipeTradingCardPng(payload, bag, latestCupVm.tempUnit);
      if (dataUrl) {
        cardPreviewEl.classList.remove('kp-hidden');
        cardPreviewEl.innerHTML = `<img src="${dataUrl}" class="bt-gold-card-thumb" alt="Gold Recipe Trading Card preview" width="216" height="270" />`;
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
        actions.onPlayPassportStampThud?.();
        shareStatusEl.textContent = `Downloaded ${filename} (1080×1350 High-DPI PNG)`;
        shareStatusEl.classList.remove('kp-hidden');
      }
      return;
    }

    if (target.closest('[data-taste-copy-btgold]') && latestCupVm) {
      const bag = latestCupVm.coffees.find((c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId) ?? null;
      const methodObj = latestCupVm.brewMethods.find((m) => m.id === latestCupVm?.activeMethodId);
      const payload = buildGoldRecipeSharePayload(
        bag,
        latestCupVm.activeRecipe,
        methodObj?.name ?? latestCupVm.activeMethodId,
        `${ratingStars.toFixed(ratingStars % 1 === 0 ? 0 : 1)} / 5 Gold`,
      );
      const code = encodeGoldRecipeShareCode(payload);
      void navigator.clipboard?.writeText?.(code).catch(() => undefined);
      btGoldInputEl.value = code;
      shareStatusEl.textContent = `Copied BTGOLD1 code (${payload.targetGrindUm} µm D50 · universal across all 30 grinders)!`;
      shareStatusEl.classList.remove('kp-hidden');
      return;
    }

    if (target.closest('[data-taste-import-btgold]') && latestCupVm) {
      const raw = btGoldInputEl.value.trim();
      const decoded = decodeGoldRecipeShareCode(raw, latestCupVm.activeGrinderId);
      if (!decoded) {
        shareStatusEl.textContent = 'Paste a valid BTGOLD1:... share code first.';
        shareStatusEl.classList.remove('kp-hidden');
        return;
      }
      actions.onImportGoldRecipeCode?.(raw);
      actions.onSelectMethod(decoded.payload.methodId);
      actions.onSetTargetWater(decoded.payload.waterG);
      shareStatusEl.textContent = `Loaded "${decoded.payload.coffeeName}" (${decoded.payload.targetGrindUm} µm) → ${decoded.translatedGrinderName}: ${decoded.translatedSettingLabel}!`;
      shareStatusEl.classList.remove('kp-hidden');
      return;
    }

    if (target.closest('[data-taste-setup-toggle]')) {
      setupEditOpen = !setupEditOpen;
      setupToggleBtn.setAttribute('aria-expanded', setupEditOpen ? 'true' : 'false');
      setupDrawerEl.classList.toggle('kp-hidden', !setupEditOpen);
      syncSetupSummaryPill();
      return;
    }

    const modeBtn = target.closest<HTMLElement>('[data-cup-mode]');
    if (modeBtn?.dataset.cupMode) {
      if (modeBtn.dataset.cupMode === 'dial') {
        actions.onNavigate('dial-in');
        return;
      }
      if (modeBtn.dataset.cupMode === 'quick' || modeBtn.dataset.cupMode === 'cva') {
        mode = modeBtn.dataset.cupMode;
        syncModeUi();
        return;
      }
    }

    const symChip = target.closest<HTMLElement>('[data-quick-sym]');
    if (symChip?.dataset.quickSym) {
      const symId = symChip.dataset.quickSym as DialInSymptomId;
      const chipDef = QUICK_SYMPTOM_CHIPS.find((c) => c.id === symId);
      if (chipDef) {
        padX = chipDef.padX;
        padY = chipDef.padY;
        syncPadUi(true, symId);
      }
      return;
    }

    const fixSaveBtn = target.closest<HTMLElement>('[data-cup-save-mode]');
    if (fixSaveBtn?.dataset.cupSaveMode) {
      const rawMode = fixSaveBtn.dataset.cupSaveMode;
      const resolvedMode: SaveTastingApplyMode =
        rawMode === 'save_only'
          ? 'save_only'
          : quickSymptom === 'great' || !quickSymptom
            ? 'save_and_lock_gold'
            : 'save_and_dial';
      submitWithFixMode(resolvedMode);
      return;
    }

    const starBtn = target.closest<HTMLElement>('[data-star-index]');
    if (starBtn && starBtn.dataset.starIndex) {
      const n = Number(starBtn.dataset.starIndex);
      ratingStars = ratingStars === n ? Math.max(0.5, n - 0.5) : n;
      renderStars();
      return;
    }

    const makeBtn = target.closest<HTMLElement>('[data-make-again]');
    if (makeBtn && makeBtn.dataset.makeAgain) {
      makeAgain = makeBtn.dataset.makeAgain as MakeAgainChoice;
      root.querySelectorAll<HTMLElement>('[data-make-again]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.makeAgain === makeAgain ? 'true' : 'false');
      });
      return;
    }

    if (target.closest('[data-pad-center]')) {
      padX = 0;
      padY = 0;
      syncPadUi(true);
      return;
    }

    const flavorBtn = target.closest<HTMLElement>('[data-quick-flavor]');
    if (flavorBtn && flavorBtn.dataset.quickFlavor) {
      const note = flavorBtn.dataset.quickFlavor;
      if (selectedFlavors.includes(note)) {
        selectedFlavors = selectedFlavors.filter((f) => f !== note);
      } else {
        selectedFlavors = [...selectedFlavors, note];
      }
      wheel.setSelected(selectedFlavors);
      syncQuickFlavorTickets();
      return;
    }

    const coolBtn = target.closest<HTMLElement>('[data-cool-sweet]');
    if (coolBtn && coolBtn.dataset.coolSweet) {
      cooling.sweetness = coolBtn.dataset.coolSweet as CoolingShift;
      root.querySelectorAll<HTMLElement>('[data-cool-sweet]').forEach((b) => {
        b.setAttribute(
          'aria-pressed',
          b.dataset.coolSweet === cooling.sweetness ? 'true' : 'false',
        );
      });
      return;
    }

    const defBtn = target.closest<HTMLElement>('[data-defect-deduct]');
    if (defBtn && defBtn.dataset.defectDeduct !== undefined) {
      defectDeduction = Number(defBtn.dataset.defectDeduct);
      root.querySelectorAll<HTMLElement>('[data-defect-deduct]').forEach((b) => {
        b.setAttribute(
          'aria-pressed',
          Number(b.dataset.defectDeduct) === defectDeduction ? 'true' : 'false',
        );
      });
      refreshCvaTotal();
      return;
    }

    if (target.closest('[data-cup-past-toggle]')) {
      pastOpen = !pastOpen;
      pastToggleBtn.setAttribute('aria-expanded', pastOpen ? 'true' : 'false');
      pastBodyEl.classList.toggle('kp-hidden', !pastOpen);
      return;
    }

    const dfBtn = target.closest<HTMLElement>('[data-cup-difluid]');
    if (dfBtn?.dataset.cupDifluid) {
      const isDry = dfBtn.dataset.cupDifluid === 'dry';
      const applyMeasuredTds = (tdsVal: number | null | undefined): void => {
        if (typeof tdsVal === 'number' && Number.isFinite(tdsVal) && tdsVal > 0) {
          const cleanTds = Number(tdsVal.toFixed(2));
          tdsInput.value = cleanTds.toFixed(2);
          const rec = latestCupVm?.activeRecipe;
          const solved = solveRefractometerExtraction({
            methodId: rec?.methodId ?? 'v60',
            doseG: rec?.doseG ?? 18,
            waterPouredG: rec?.waterG ?? 300,
            tdsPct: cleanTds,
          });
          if (Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0) {
            eyInput.value = solved.primaryEyPct.toFixed(1);
          }
        }
      };
      if (actions.onReadBleRefractometer) {
        void Promise.resolve(actions.onReadBleRefractometer(isDry)).then((val) => {
          if (typeof val === 'number') {
            applyMeasuredTds(val);
          } else if (latestCupVm?.hardware?.lastMeasuredTdsPct) {
            applyMeasuredTds(latestCupVm.hardware.lastMeasuredTdsPct);
          }
        });
      } else if (isDry) {
        applyMeasuredTds(1.38);
      }
      return;
    }

    const saveBtn = target.closest<HTMLElement>('[data-cup-save]');
    if (saveBtn) {
      submit(saveBtn.dataset.cupSave === 'dial');
    }
  };

  padEl.addEventListener('pointerdown', onPadPointerDown);
  padEl.addEventListener('pointermove', onPadPointerMove);
  padEl.addEventListener('pointerup', onPadPointerUp);
  padEl.addEventListener('pointercancel', onPadPointerUp);
  padEl.addEventListener('keydown', onPadKeyDown);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);

  renderStars();
  syncPadUi(false);
  refreshCvaTotal();

  const renderPastTastings = (vm: UiViewModel): void => {
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId);
    const ids = new Set<string>(
      coffee ? [coffee.id, coffee.coffeeId, ...(coffee.legacyCoffeeIds ?? [])] : [],
    );
    const matching = vm.tastings.filter((t) => ids.has(t.coffeeId));
    pastHeadingEl.textContent = `Past Tastings & Notes (${matching.length})`;

    if (matching.length === 0) {
      priorStripEl.classList.add('kp-hidden');
      priorStripEl.innerHTML = '';
      pastBodyEl.innerHTML =
        '<p class="kp-hint">No tastings logged for this coffee yet. Your scores, flavor tags, and notes will appear here.</p>';
      return;
    }

    const bestEntry = [...matching].sort(
      (a, b) => (b.quick.ratingStars ?? 0) - (a.quick.ratingStars ?? 0),
    )[0];
    const latestEntry = matching[matching.length - 1];
    const bestStarsVal = typeof bestEntry?.quick.ratingStars === 'number' ? bestEntry.quick.ratingStars : 0;
    const latestNote = (latestEntry?.generalNotes ?? '').trim();
    const priorFlavors = [
      ...new Set(
        matching.flatMap((t) => [...(t.quick.flavorsLiked ?? []), ...(t.cva.flavorWords?.flavor ?? [])]),
      ),
    ].slice(0, 4);
    priorStripEl.classList.remove('kp-hidden');
    priorStripEl.innerHTML = `
      <div class="bt-cup-prior-strip__head bt-tnum">
        <strong>Prior Cups on This Bag (${matching.length})</strong>
        ${bestStarsVal > 0 ? `<span class="bt-cup-prior-strip__best">${renderUiIcon('starFilled', { size: 13 })} Best ${bestStarsVal.toFixed(1)}/5</span>` : ''}
      </div>
      ${priorFlavors.length > 0 ? `<div class="bt-cup-prior-strip__meta">Noted before: ${escapeHtml(priorFlavors.join(' · '))}</div>` : ''}
      ${latestNote ? `<p class="bt-cup-prior-strip__note">&ldquo;${escapeHtml(latestNote)}&rdquo;</p>` : ''}
    `;

    const recent = matching
      .map((t, idx) => ({ t, tryNum: idx + 1 }))
      .slice(-10)
      .reverse();

    pastBodyEl.innerHTML = recent
      .map(({ t, tryNum }) => {
        const flavors = [
          ...(t.quick.flavorsLiked ?? []),
          ...(t.cva.flavorWords?.flavor ?? []),
        ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);
        const noteText = (t.generalNotes ?? '').trim();
        return `
          <div class="bt-shop-entry" style="padding:10px 4px;">
            <div class="bt-row bt-row--between">
              <strong class="bt-tnum">Try #${tryNum} &middot; ${escapeHtml(t.brew.methodRaw || t.brew.methodId)}</strong>
              <span class="kp-hint bt-tnum">${escapeHtml(t.cuppingDate || t.savedAt.slice(0, 10))}</span>
            </div>
            <div class="bt-row">
              ${
                typeof t.quick.ratingStars === 'number' && t.quick.ratingStars > 0
                  ? `<span class="kp-ticket bt-tnum">${renderUiIcon('starFilled', { size: 13 })} ${t.quick.ratingStars.toFixed(1)} / 5</span>`
                  : ''
              }
              ${
                typeof t.cva.totalScore === 'number' && t.cva.totalScore > 0
                  ? `<span class="kp-ticket kp-ticket--matcha bt-tnum">CVA ${t.cva.totalScore.toFixed(1)}</span>`
                  : ''
              }
              ${t.dialIn.symptom ? `<span class="kp-ticket">${escapeHtml(t.dialIn.symptom)}</span>` : ''}
            </div>
            ${flavors.length > 0 ? `<div class="kp-hint">Flavors: ${escapeHtml(flavors.join(', '))}</div>` : ''}
            ${noteText ? `<p class="bt-shop-entry__notes">${escapeHtml(noteText)}</p>` : ''}
          </div>
        `;
      })
      .join('');
  };

  const update = (vm: UiViewModel): void => {
    latestCupVm = vm;
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const nextCoffeeId = coffee?.id ?? vm.activeCoffeeId ?? '';
    // BT-050: Reset cupping draft state cleanly when switching to a different coffee
    if (lastActiveCoffeeId && nextCoffeeId && nextCoffeeId !== lastActiveCoffeeId) {
      resetCuppingDraftState();
    }
    activeCoffeeId = nextCoffeeId;
    if (nextCoffeeId) {
      lastActiveCoffeeId = nextCoffeeId;
    }
    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);
    if (!setupOverrideDirty) {
      const rec = vm.activeRecipe;
      const snap =
        vm.lastCompletedBrewSetup &&
        vm.lastCompletedBrewSetup.coffeeId === vm.activeCoffeeId
          ? vm.lastCompletedBrewSetup
          : null;
      const mObj = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
      ovMethodInput.value = snap?.methodName || mObj?.shortName || vm.activeMethodId;
      ovGrindInput.value = snap?.grindSetting || rec?.grinderSettingLabel || '';
      ovDoseInput.value = (snap?.doseG ?? rec?.doseG ?? 18).toFixed(1);
      ovWaterInput.value = String(Math.round(snap?.waterG ?? rec?.waterG ?? 288));
      ovTempInput.value = String(Math.round(snap?.tempF ?? rec?.tempF ?? 201));
      ovTimeInput.value = String(
        Math.round(
          snap && snap.elapsedS > 0
            ? snap.elapsedS
            : vm.timer.elapsedS > 10
              ? vm.timer.elapsedS
              : rec?.totalTimeS ?? 190,
        ),
      );
    }
    syncSetupSummaryPill();
    renderPastTastings(vm);
    syncInlineFixPreview();

    const noteKey = `${activeCoffeeId}|${coffee?.bagNotesRaw ?? ''}`;
    if (noteKey !== lastCoffeeNoteKey) {
      lastCoffeeNoteKey = noteKey;
      const bagNotes = coffee ? normalizeBagNotes(coffee.bagNotes, coffee.bagNotesRaw, 6) : [];
      const merged = new Set<string>([...bagNotes, ...FALLBACK_QUICK_FLAVORS]);
      availableQuickFlavors = [...merged].slice(0, 12);
      syncQuickFlavorTickets();
    }

    if (
      typeof vm.hardware?.lastMeasuredTdsPct === 'number' &&
      Number.isFinite(vm.hardware.lastMeasuredTdsPct) &&
      vm.hardware.lastMeasuredTdsPct > 0 &&
      lastSyncedHwTds !== vm.hardware.lastMeasuredTdsPct
    ) {
      lastSyncedHwTds = vm.hardware.lastMeasuredTdsPct;
      const cleanTds = Number(vm.hardware.lastMeasuredTdsPct.toFixed(2));
      tdsInput.value = cleanTds.toFixed(2);
      const rec = vm.activeRecipe;
      const solved = solveRefractometerExtraction({
        methodId: rec?.methodId ?? 'v60',
        doseG: rec?.doseG ?? 18,
        waterPouredG: rec?.waterG ?? 300,
        tdsPct: cleanTds,
      });
      if (Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0) {
        eyInput.value = solved.primaryEyPct.toFixed(1);
      }
    }
  };

  return {
    element: root,
    update,
    dispose(): void {
      padEl.removeEventListener('pointerdown', onPadPointerDown);
      padEl.removeEventListener('pointermove', onPadPointerMove);
      padEl.removeEventListener('pointerup', onPadPointerUp);
      padEl.removeEventListener('pointercancel', onPadPointerUp);
      padEl.removeEventListener('keydown', onPadKeyDown);
      root.removeEventListener('input', onInput);
      root.removeEventListener('click', onClick);
      coffeePicker.dispose();
      wheel.dispose();
    },
  };
}
