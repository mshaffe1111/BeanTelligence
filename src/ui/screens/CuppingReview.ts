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
  BrewMethodId,
  CoffeeBag,
  CoolingShift,
  DialInSymptomId,
  MakeAgainChoice,
  TastingRecord,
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
  formatProcessLabel,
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
import {
  buildChronologicalTryNumberMap,
  buildCountryRegionLabel,
  CUPPING_TARGET_TAB_SESSION_KEY,
  describeTdsEyZone,
  EDIT_TASTING_SESSION_KEY,
  getTastingCvaScore,
  getTastingEffectiveEyPct,
  getTastingFlavors,
  getTastingMeasuredTdsPct,
  getTastingStarRating,
  getTastingUnifiedScore0to100,
  parseElevationMeters,
  resolveBagOriginClean,
  resolveBagRegionClean,
  sortTastingsChronologicallyAsc,
  summarizeBagReviews,
} from '../utils/sprint16PalateHelpers.ts';
import { mapTastePadToDialIn } from '../utils/uiCraftHelpers.ts';

type CupMode = 'quick' | 'cva' | 'reviews';
type ReviewLensId = 'both' | 'stars' | 'sca';
type ReviewGroupingId = 'by_coffee' | 'all_cups';
type ReviewFilterId = 'all' | 'measured_tds' | 'gold' | 'untasted';
type ReviewSortId =
  | 'high_stars'
  | 'low_stars'
  | 'high_sca'
  | 'low_sca'
  | 'recent'
  | 'origin'
  | 'most_tasted'
  | 'high_tds';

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
  // Sprint 16: True In-Place Tasting Editor & My Reviews Explorer state (never wiped on update!)
  let editingTastingId: string | null = null;
  let editingBannerLabel = '';
  let lastSavedTdsSummary = '';
  let reviewLens: ReviewLensId = 'both';
  let reviewGrouping: ReviewGroupingId = 'by_coffee';
  let reviewFilter: ReviewFilterId = 'all';
  let reviewSort: ReviewSortId = 'high_stars';
  let reviewSearchQuery = '';
  let inlineTdsEditId: string | null = null;
  let confirmDeleteTastingId: string | null = null;
  const reviewTryIndexByCoffeeId = new Map<string, number>();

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
    <div class="bt-screen-head bt-cup-head">
      <div class="bt-screen-head__copy">
        <h1>Taste + Tune Next Cup</h1>
      </div>
      <div class="bt-sliding-track bt-cup-mode-track" role="group" aria-label="Taste mode">
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="quick" aria-pressed="true">Quick Taste</button>
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="cva" aria-pressed="false">Full SCA</button>
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="reviews" aria-pressed="false" data-cup-reviews-tab="1">My Tastings</button>
        <button type="button" class="bt-sliding-track__opt" data-cup-mode="dial" aria-pressed="false">Dial-In</button>
      </div>
    </div>

    <div id="bt-cup-saved-banner" class="bt-cup-saved-banner kp-hidden" data-cup-saved-banner="1" role="status" aria-live="polite">
      <span class="bt-tnum" data-cup-saved-banner-text="1">Tasting Saved</span>
      <button type="button" class="bt-btn bt-btn--compact bt-btn--forest" data-cup-jump-reviews="1">
        <span>View or Edit in My Tastings &rarr;</span>
      </button>
    </div>

    <div id="bt-cup-edit-banner" class="bt-cup-edit-banner kp-hidden" data-cup-edit-banner="1" role="status" aria-live="polite">
      <div class="bt-cup-edit-banner__copy">
        <span class="bt-cup-edit-banner__kicker">IN-PLACE EDIT MODE &middot; WON'T CREATE A DUPLICATE CUP</span>
        <strong data-cup-edit-banner-text="1">Editing Saved Cup</strong>
      </div>
      <button type="button" id="bt-cup-cancel-edit" class="bt-btn bt-btn--compact bt-btn--mist" data-cup-cancel-edit="1">
        <span>Cancel Edit (Start New Cup)</span>
      </button>
    </div>

    <div data-cup-picker-slot="1"></div>

    <div class="bt-taste-setup-wrap" data-cup-form-chrome="1">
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
          <div id="bt-cup-quick-tds-strip" class="bt-quick-tds-strip" data-quick-tds-strip="1">
            <div class="bt-quick-tds-strip__head">
              <label class="kp-label" for="bt-cup-quick-tds">Refractometer TDS % (Optional &middot; Auto-Saves EY%)</label>
              <span class="bt-quick-tds-verdict bt-tnum kp-hidden" data-quick-tds-verdict="1" aria-live="polite"></span>
            </div>
            <div class="bt-quick-tds-strip__controls">
              <input id="bt-cup-quick-tds" class="kp-input kp-tnum bt-quick-tds-input" type="number" min="0.4" max="20" step="0.01" placeholder="e.g. 1.38" aria-label="Measured TDS percentage" />
              <button type="button" id="bt-cup-quick-difluid" class="bt-btn bt-btn--compact bt-btn--clay" data-cup-difluid="real" aria-label="Read DiFluid R2 Refractometer">
                ${renderUiIcon('refractometerPrism', { size: 16 })}
                <span>Read R2</span>
              </button>
              <button type="button" class="bt-btn bt-btn--compact bt-btn--mist kp-hidden" data-cup-clear-tds="1">
                <span>Clear</span>
              </button>
            </div>
            <p class="kp-hint bt-tnum kp-hidden" data-cup-saved-tds-notice="1" role="status"></p>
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

    <section id="bt-cup-reviews-pane" class="bt-reviews-explorer kp-hidden" data-pane-reviews="1" aria-label="My Tastings and Best Coffees Explorer">
      <div class="bt-reviews-quick-strip" data-rev-quick-strip="1" aria-label="Favorite, Least Favorite, Top Region and Highest Cupping Score summary"></div>

      <div class="bt-reviews-toolbar">
        <div class="bt-reviews-controls-top">
          <div class="bt-sliding-track" role="group" aria-label="Grouping view">
            <button type="button" class="bt-sliding-track__opt" data-rev-group="by_coffee" aria-pressed="true">Group by Coffee</button>
            <button type="button" class="bt-sliding-track__opt" data-rev-group="all_cups" aria-pressed="false" data-rev-count-all="1">All Cups (0)</button>
          </div>
          <div class="bt-sliding-track" role="group" aria-label="Rating lens">
            <button type="button" class="bt-sliding-track__opt" data-rev-lens="both" aria-pressed="true">Both</button>
            <button type="button" class="bt-sliding-track__opt" data-rev-lens="stars" aria-pressed="false">Stars</button>
            <button type="button" class="bt-sliding-track__opt" data-rev-lens="sca" aria-pressed="false">SCA Score</button>
          </div>
        </div>

        <div class="bt-reviews-filter-row" role="group" aria-label="Filter tastings">
          <button type="button" class="kp-rocker__key" data-rev-filter="all" aria-pressed="true" data-rev-count-tasted="1">Tasted (0)</button>
          <button type="button" class="kp-rocker__key" data-rev-filter="measured_tds" aria-pressed="false" data-rev-count-tds="1">TDS% (0)</button>
          <button type="button" class="kp-rocker__key" data-rev-filter="gold" aria-pressed="false">Gold</button>
          <button type="button" class="kp-rocker__key kp-hidden" data-rev-filter="untasted" aria-pressed="false" data-rev-count-untasted="1">Untasted (0)</button>
        </div>

        <div class="bt-reviews-sort-search">
          <div class="bt-search-bar bt-reviews-search">
            <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 17 })}</span>
            <label class="kp-sr-only" for="bt-reviews-search">Search tastings and coffees</label>
            <input id="bt-reviews-search" class="kp-input" type="search" placeholder="Search coffee, roaster, flavor..." autocomplete="off" />
          </div>
          <div class="bt-reviews-sort-row" role="group" aria-label="Sort tastings">
            <span class="bt-reviews-sort-label">Sort:</span>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="high_stars" aria-pressed="true">Favorite &starf;</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="low_stars" aria-pressed="false">Least &starf;</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="high_sca" aria-pressed="false">High SCA</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="low_sca" aria-pressed="false">Low SCA</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="recent" aria-pressed="false">Newest</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="origin" aria-pressed="false">Region</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="most_tasted" aria-pressed="false">Most Tasted</button>
            <button type="button" class="bt-rev-sort-btn" data-rev-sort="high_tds" aria-pressed="false">High TDS</button>
          </div>
        </div>
      </div>

      <div class="bt-reviews-summary-bar bt-tnum" data-rev-summary="1"></div>
      <div class="bt-reviews-list" data-rev-list="1"></div>
    </section>

    <div class="kp-panel bt-stack" data-cup-form-chrome="1">
      <div class="kp-field">
        <label class="kp-label" for="bt-cup-notes">Tasting Notes</label>
        <textarea id="bt-cup-notes" class="kp-textarea" style="min-height:84px;" placeholder="What stood out hot vs. warm? Sweetness, florals, finish..."></textarea>
      </div>
      <div class="bt-row">
        <button type="button" class="bt-btn bt-btn--terracotta kp-btn--lg" data-cup-save="dial">
          ${renderUiIcon('dialIn', { size: 20 })}
          <span data-cup-save-dial-label="1">Save &amp; Perfect Next Cup</span>
        </button>
        <button type="button" class="bt-btn kp-btn--lg" data-cup-save="stay">
          ${renderUiIcon('check', { size: 18 })}
          <span data-cup-save-stay-label="1">Save Tasting</span>
        </button>
      </div>
    </div>

    <div class="bt-stack bt-stack--sm" data-cup-past-wrap="1" data-cup-form-chrome="1">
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
  const paneReviews = root.querySelector('[data-pane-reviews]') as HTMLElement;
  const savedBannerEl = root.querySelector('[data-cup-saved-banner]') as HTMLElement;
  const savedBannerTextEl = root.querySelector('[data-cup-saved-banner-text]') as HTMLElement;
  const editBannerEl = root.querySelector('[data-cup-edit-banner]') as HTMLElement;
  const editBannerTextEl = root.querySelector('[data-cup-edit-banner-text]') as HTMLElement;
  const quickTdsInput = root.querySelector('#bt-cup-quick-tds') as HTMLInputElement;
  const quickTdsVerdictEl = root.querySelector('[data-quick-tds-verdict]') as HTMLElement;
  const quickTdsClearBtn = root.querySelector('[data-cup-clear-tds]') as HTMLButtonElement;
  const savedTdsNoticeEl = root.querySelector('[data-cup-saved-tds-notice]') as HTMLElement;
  const saveDialLabelEl = root.querySelector('[data-cup-save-dial-label]') as HTMLElement;
  const saveStayLabelEl = root.querySelector('[data-cup-save-stay-label]') as HTMLElement;
  const reviewsTabBtn = root.querySelector('[data-cup-reviews-tab]') as HTMLButtonElement;
  const revQuickStripEl = root.querySelector('[data-rev-quick-strip]') as HTMLElement;
  const revCountAllBtn = root.querySelector('[data-rev-count-all]') as HTMLButtonElement;
  const revCountTastedBtn = root.querySelector('[data-rev-count-tasted]') as HTMLButtonElement;
  const revCountTdsBtn = root.querySelector('[data-rev-count-tds]') as HTMLButtonElement;
  const revCountUntastedBtn = root.querySelector('[data-rev-count-untasted]') as HTMLButtonElement;
  const revSearchInput = root.querySelector('#bt-reviews-search') as HTMLInputElement;
  const revSummaryEl = root.querySelector('[data-rev-summary]') as HTMLElement;
  const revListEl = root.querySelector('[data-rev-list]') as HTMLElement;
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

    inlineFixBtnEl.classList.toggle('bt-btn--sprout', isGold && !editingTastingId);
    inlineFixBtnEl.classList.toggle('bt-btn--terracotta', !isGold || Boolean(editingTastingId));
    if (editingTastingId) {
      inlineFixCtaEl.textContent = isGold
        ? 'Update Saved Cup In-Place'
        : 'Update & Tune Next Brew';
      saveDialLabelEl.textContent = 'Update & Tune Next Cup';
      saveStayLabelEl.textContent = 'Update Saved Cup In-Place';
    } else {
      inlineFixCtaEl.textContent = isGold
        ? 'Save & Lock Gold Recipe'
        : 'Save Taste & Apply Fix';
      saveDialLabelEl.textContent = 'Save & Perfect Next Cup';
      saveStayLabelEl.textContent = 'Save Tasting';
    }
  };

  const syncEditBannerUi = (): void => {
    if (editingTastingId) {
      editBannerEl.classList.remove('kp-hidden');
      editBannerTextEl.textContent = editingBannerLabel || 'Editing Saved Cup';
    } else {
      editBannerEl.classList.add('kp-hidden');
    }
    syncInlineFixPreview();
  };

  // BT-203: Live EY% recalculation on EVERY keystroke in EITHER #bt-cup-quick-tds OR #bt-cup-tds!
  const syncLiveTdsReadout = (
    source: 'quick' | 'cva' | 'ey_manual' | 'sync',
    rawVal?: string,
  ): void => {
    const valStr =
      rawVal !== undefined
        ? rawVal
        : source === 'quick'
          ? quickTdsInput.value
          : tdsInput.value;
    if (source === 'quick') {
      tdsInput.value = valStr;
    } else if (source === 'cva') {
      quickTdsInput.value = valStr;
    } else if (source === 'sync') {
      quickTdsInput.value = valStr;
      tdsInput.value = valStr;
    }
    const parsed = Number(valStr.trim());
    if (valStr.trim() && Number.isFinite(parsed) && parsed > 0) {
      quickTdsClearBtn.classList.remove('kp-hidden');
      const rec = latestCupVm?.activeRecipe;
      const doseG = ovDoseInput.value.trim() ? Number(ovDoseInput.value) : rec?.doseG ?? 18;
      const waterG = ovWaterInput.value.trim() ? Number(ovWaterInput.value) : rec?.waterG ?? 288;
      const methodId = (rec?.methodId ?? latestCupVm?.activeMethodId ?? 'v60') as BrewMethodId;
      const solved = solveRefractometerExtraction({
        methodId,
        doseG: Number.isFinite(doseG) && doseG > 0 ? doseG : 18,
        waterPouredG: Number.isFinite(waterG) && waterG > 0 ? waterG : 288,
        tdsPct: parsed,
      });
      const computedEy =
        Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0
          ? solved.primaryEyPct
          : 0;
      if (computedEy > 0 && source !== 'ey_manual') {
        eyInput.value = computedEy.toFixed(1);
      }
      const effEy =
        source === 'ey_manual' && eyInput.value.trim() && Number.isFinite(Number(eyInput.value))
          ? Number(eyInput.value)
          : computedEy;
      const verdict = effEy > 0 ? describeTdsEyZone(parsed, effEy, methodId === 'espresso') : 'Measured';
      quickTdsVerdictEl.textContent =
        effEy > 0
          ? `${parsed.toFixed(2)}% TDS → ${effEy.toFixed(1)}% EY · ${verdict}`
          : `${parsed.toFixed(2)}% TDS`;
      quickTdsVerdictEl.classList.remove('kp-hidden');
    } else {
      quickTdsClearBtn.classList.add('kp-hidden');
      quickTdsVerdictEl.classList.add('kp-hidden');
      quickTdsVerdictEl.textContent = '';
      if (!valStr.trim()) {
        eyInput.value = '';
      }
    }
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
    paneReviews.classList.toggle('kp-hidden', mode !== 'reviews');
    pickerSlot.classList.toggle('kp-hidden', mode === 'reviews');
    root.querySelectorAll<HTMLElement>('[data-cup-form-chrome]').forEach((el) => {
      el.classList.toggle('kp-hidden', mode === 'reviews');
    });
    if (mode === 'reviews' && latestCupVm) {
      renderReviewsExplorer(latestCupVm);
    }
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
    const rawTdsStr = tdsInput.value.trim() || quickTdsInput.value.trim();
    const tdsNum = rawTdsStr ? Number(rawTdsStr) : undefined;
    let eyNum = eyInput.value.trim() ? Number(eyInput.value) : undefined;
    if (typeof tdsNum === 'number' && Number.isFinite(tdsNum) && tdsNum > 0 && (!eyNum || !Number.isFinite(eyNum))) {
      const rec = latestCupVm?.activeRecipe;
      const doseG = ovDoseInput.value.trim() ? Number(ovDoseInput.value) : rec?.doseG ?? 18;
      const waterG = ovWaterInput.value.trim() ? Number(ovWaterInput.value) : rec?.waterG ?? 288;
      const solved = solveRefractometerExtraction({
        methodId: (rec?.methodId ?? latestCupVm?.activeMethodId ?? 'v60') as BrewMethodId,
        doseG: Number.isFinite(doseG) && doseG > 0 ? doseG : 18,
        waterPouredG: Number.isFinite(waterG) && waterG > 0 ? waterG : 288,
        tdsPct: tdsNum,
      });
      if (Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0) {
        eyNum = Number(solved.primaryEyPct.toFixed(1));
      }
    }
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
      measuredTdsPct: typeof tdsNum === 'number' && Number.isFinite(tdsNum) && tdsNum > 0 ? tdsNum : undefined,
      measuredEyPct: typeof eyNum === 'number' && Number.isFinite(eyNum) && eyNum > 0 ? eyNum : undefined,
      generalNotes: combinedNote,
      goToDialInAfter,
      editingTastingId: editingTastingId ?? undefined,
      setupOverride,
    };
  };

  const finalizePostSave = (sub: UiCuppingSubmission, wasEdit: boolean): void => {
    const tdsPart =
      sub.measuredTdsPct && sub.measuredTdsPct > 0
        ? ` · ${sub.measuredTdsPct.toFixed(2)}% TDS${sub.measuredEyPct ? ` · ${sub.measuredEyPct.toFixed(1)}% EY` : ''}`
        : '';
    savedBannerTextEl.textContent = `${wasEdit ? 'Saved Cup Updated' : 'Tasting Saved'}${tdsPart}`;
    savedBannerEl.classList.remove('kp-hidden');
    if (sub.measuredTdsPct && sub.measuredTdsPct > 0) {
      lastSavedTdsSummary = `${wasEdit ? 'Updated' : 'Saved'} ${sub.measuredTdsPct.toFixed(2)}% TDS${
        sub.measuredEyPct ? ` · ${sub.measuredEyPct.toFixed(1)}% EY` : ''
      } on this cup.`;
      savedTdsNoticeEl.textContent = lastSavedTdsSummary;
      savedTdsNoticeEl.classList.remove('kp-hidden');
    }
    editingTastingId = null;
    editingBannerLabel = '';
    notesInput.value = '';
    quickNoteInput.value = '';
    quickTdsInput.value = '';
    tdsInput.value = '';
    eyInput.value = '';
    setupOverrideDirty = false;
    syncLiveTdsReadout('sync', '');
    syncEditBannerUi();
  };

  const submit = (goToDialInAfter: boolean): void => {
    const sub = buildSubmission(goToDialInAfter);
    const editId = editingTastingId;
    if (editId && actions.onUpdateTasting) {
      actions.onUpdateTasting(editId, sub, goToDialInAfter ? 'save_and_dial' : 'save_only');
    } else {
      actions.onSaveTasting(sub);
    }
    finalizePostSave(sub, Boolean(editId));
  };

  const submitWithFixMode = (applyMode: SaveTastingApplyMode): void => {
    if (applyMode === 'save_and_lock_gold') {
      actions.onPlayPassportStampThud?.();
    }
    const sub = buildSubmission(applyMode === 'save_and_dial');
    const editId = editingTastingId;
    if (editId && actions.onUpdateTasting) {
      actions.onUpdateTasting(editId, sub, applyMode);
    } else if (actions.onSaveTastingAndApplyDialIn) {
      actions.onSaveTastingAndApplyDialIn(sub, applyMode);
    } else {
      actions.onSaveTasting(sub);
      if (applyMode === 'save_and_lock_gold') {
        actions.onLockGoldRecipe();
      } else if (applyMode === 'save_and_dial' && quickSymptom) {
        actions.onApplyDialIn(quickSymptom);
      }
    }
    finalizePostSave(sub, Boolean(editId));
  };

  const enterEditTastingMode = (tasting: TastingRecord, vm: UiViewModel): void => {
    const bag = vm.coffees.find(
      (c) =>
        c.id === tasting.coffeeId ||
        c.coffeeId === tasting.coffeeId ||
        (c.legacyCoffeeIds ?? []).includes(tasting.coffeeId),
    );
    const bagId = bag?.id ?? tasting.coffeeId;
    const tryMap = buildChronologicalTryNumberMap(vm.tastings);
    const tryIndex = tryMap.get(tasting.id) ?? 1;
    const dateStr = tasting.cuppingDate || tasting.savedAt.slice(0, 10);
    const coffeeName = bag?.name || tasting.coffee.coffeeName || 'Saved Coffee';

    editingTastingId = tasting.id;
    editingBannerLabel = `${coffeeName} · Try #${tryIndex} (${dateStr})`;
    activeCoffeeId = bagId;
    lastActiveCoffeeId = bagId;
    if (bagId && bagId !== vm.activeCoffeeId) {
      actions.onSelectCoffee(bagId, 'cupping');
    }

    mode = tasting.scoreKind === 'cva_affective' ? 'cva' : 'quick';
    ratingStars = getTastingStarRating(tasting) || 4;
    makeAgain = tasting.quick.makeAgain || 'yes';
    selectedFlavors = getTastingFlavors(tasting);
    wheel.setSelected(selectedFlavors);

    const padArr = tasting.cva.intensities?.padXY;
    if (Array.isArray(padArr) && padArr.length === 2 && Number.isFinite(padArr[0]) && Number.isFinite(padArr[1])) {
      padX = Number(padArr[0]);
      padY = Number(padArr[1]);
    } else {
      const symChip = QUICK_SYMPTOM_CHIPS.find((c) => c.id === tasting.dialIn.symptom);
      padX = symChip?.padX ?? 0;
      padY = symChip?.padY ?? 0;
    }
    quickSymptom = tasting.dialIn.symptom || 'great';

    for (const f of CVA_FIELDS) {
      const val = Number((tasting.cva as unknown as Record<string, unknown>)[f.key] ?? 7);
      const clamped = Number.isFinite(val) ? Math.max(1, Math.min(9, Math.round(val))) : 7;
      cvaScores[f.key] = clamped;
      const slider = root.querySelector<HTMLInputElement>(`[data-cva-slider="${f.key}"]`);
      if (slider) {
        slider.value = String(clamped);
        slider.setAttribute('aria-valuetext', `${clamped} out of 9`);
      }
      const readout = root.querySelector(`[data-cva-val="${f.key}"]`);
      if (readout) readout.textContent = `${clamped} / 9`;
    }
    defectDeduction = Number(tasting.cva.defectDeduction ?? 0) || 0;
    cooling.sweetness = tasting.cva.cooling?.sweetness || 'same';

    // Restore setup overrides cleanly
    setupOverrideDirty = true;
    ovMethodInput.value = tasting.brew.methodRaw || tasting.brew.methodId || '';
    ovGrindInput.value = tasting.brew.grindSetting || (tasting.brew.grindTargetUm ? `${Math.round(tasting.brew.grindTargetUm)} µm` : '');
    ovDoseInput.value = typeof tasting.brew.doseG === 'number' ? tasting.brew.doseG.toFixed(1) : '';
    ovWaterInput.value = typeof tasting.brew.waterG === 'number' ? String(Math.round(tasting.brew.waterG)) : '';
    ovTempInput.value = typeof tasting.brew.tempF === 'number' ? String(Math.round(tasting.brew.tempF)) : '';
    ovTimeInput.value = typeof tasting.brew.actualTimeS === 'number'
      ? String(Math.round(tasting.brew.actualTimeS))
      : typeof tasting.brew.targetTimeS === 'number'
        ? String(Math.round(tasting.brew.targetTimeS))
        : '';

    const noteVal = (tasting.generalNotes ?? '').trim();
    notesInput.value = noteVal;
    quickNoteInput.value = noteVal;

    const measuredTds = getTastingMeasuredTdsPct(tasting);
    const measuredEy = getTastingEffectiveEyPct(tasting);
    if (measuredTds !== null) {
      eyInput.value = measuredEy !== null ? measuredEy.toFixed(1) : '';
      syncLiveTdsReadout('sync', measuredTds.toFixed(2));
    } else {
      syncLiveTdsReadout('sync', '');
    }

    root.querySelectorAll<HTMLElement>('[data-make-again]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.makeAgain === makeAgain ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-cool-sweet]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.coolSweet === cooling.sweetness ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-defect-deduct]').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.defectDeduct) === defectDeduction ? 'true' : 'false');
    });

    renderStars();
    syncPadUi(false, (quickSymptom || 'great') as DialInSymptomId);
    syncQuickFlavorTickets();
    refreshCvaTotal();
    syncSetupSummaryPill();
    syncEditBannerUi();
    syncModeUi();
    editBannerEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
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
    quickTdsInput.value = '';
    eyInput.value = '';
    syncLiveTdsReadout('sync', '');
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
    if (target.id === 'bt-cup-quick-tds') {
      syncLiveTdsReadout('quick', target.value);
      return;
    }
    if (target.id === 'bt-cup-tds') {
      syncLiveTdsReadout('cva', target.value);
      return;
    }
    if (target.id === 'bt-cup-ey') {
      if (quickTdsInput.value.trim() || tdsInput.value.trim()) {
        syncLiveTdsReadout('ey_manual', tdsInput.value || quickTdsInput.value);
      }
      return;
    }
    if (target.id === 'bt-reviews-search') {
      reviewSearchQuery = target.value;
      if (latestCupVm) renderReviewsExplorer(latestCupVm);
      return;
    }
    if (target.id.startsWith('bt-cup-ov-')) {
      setupOverrideDirty = true;
      syncSetupSummaryPill();
      if (quickTdsInput.value.trim()) {
        syncLiveTdsReadout('quick', quickTdsInput.value);
      }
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

    if (target.closest('[data-cup-jump-reviews]')) {
      mode = 'reviews';
      savedBannerEl.classList.add('kp-hidden');
      syncModeUi();
      return;
    }

    const quickJumpBtn = target.closest<HTMLElement>('[data-rev-quick-jump]');
    if (quickJumpBtn?.dataset.revQuickJump && latestCupVm) {
      const actionType = quickJumpBtn.dataset.revQuickJump;
      const qVal = quickJumpBtn.dataset.revQuickQuery ?? '';
      if (actionType === 'favorite') {
        reviewGrouping = 'by_coffee';
        reviewSort = 'high_stars';
        reviewFilter = 'all';
        reviewSearchQuery = qVal;
      } else if (actionType === 'least') {
        reviewGrouping = 'by_coffee';
        reviewSort = 'low_stars';
        reviewFilter = 'all';
        reviewSearchQuery = qVal;
      } else if (actionType === 'region') {
        reviewGrouping = 'by_coffee';
        reviewSort = 'high_stars';
        reviewFilter = 'all';
        reviewSearchQuery = qVal;
      } else if (actionType === 'sca') {
        reviewGrouping = 'by_coffee';
        reviewLens = 'sca';
        reviewSort = 'high_sca';
        reviewFilter = 'all';
        reviewSearchQuery = qVal;
      }
      revSearchInput.value = reviewSearchQuery;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    const revGroupBtn = target.closest<HTMLElement>('[data-rev-group]');
    if (revGroupBtn?.dataset.revGroup && latestCupVm) {
      reviewGrouping = revGroupBtn.dataset.revGroup as ReviewGroupingId;
      inlineTdsEditId = null;
      confirmDeleteTastingId = null;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    const revLensBtn = target.closest<HTMLElement>('[data-rev-lens]');
    if (revLensBtn?.dataset.revLens && latestCupVm) {
      reviewLens = revLensBtn.dataset.revLens as ReviewLensId;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    if (target.closest('[data-cup-cancel-edit]')) {
      editingTastingId = null;
      editingBannerLabel = '';
      resetCuppingDraftState();
      syncEditBannerUi();
      return;
    }

    if (target.closest('[data-cup-clear-tds]')) {
      syncLiveTdsReadout('sync', '');
      return;
    }

    const editPastBtn = target.closest<HTMLElement>('[data-cup-edit-tasting]');
    if (editPastBtn?.dataset.cupEditTasting && latestCupVm) {
      const found = latestCupVm.tastings.find((x) => x.id === editPastBtn.dataset.cupEditTasting);
      if (found) enterEditTastingMode(found, latestCupVm);
      return;
    }

    const revFilterBtn = target.closest<HTMLElement>('[data-rev-filter]');
    if (revFilterBtn?.dataset.revFilter && latestCupVm) {
      reviewFilter = revFilterBtn.dataset.revFilter as ReviewFilterId;
      inlineTdsEditId = null;
      confirmDeleteTastingId = null;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    const revSortBtn = target.closest<HTMLElement>('[data-rev-sort]');
    if (revSortBtn?.dataset.revSort && latestCupVm) {
      reviewSort = revSortBtn.dataset.revSort as ReviewSortId;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    const revTryStepBtn = target.closest<HTMLElement>('[data-rev-try-step]');
    if (revTryStepBtn?.dataset.revTryStep && revTryStepBtn.dataset.revTryCoffee && latestCupVm) {
      const cid = revTryStepBtn.dataset.revTryCoffee;
      const nextIdx = Number(revTryStepBtn.dataset.revTryStep);
      if (Number.isFinite(nextIdx) && nextIdx >= 0) {
        reviewTryIndexByCoffeeId.set(cid, nextIdx);
        inlineTdsEditId = null;
        renderReviewsExplorer(latestCupVm);
      }
      return;
    }

    const inlineTdsToggle = target.closest<HTMLElement>('[data-rev-inline-tds-open]');
    if (inlineTdsToggle?.dataset.revInlineTdsOpen && latestCupVm) {
      const tid = inlineTdsToggle.dataset.revInlineTdsOpen;
      inlineTdsEditId = inlineTdsEditId === tid ? null : tid;
      renderReviewsExplorer(latestCupVm);
      return;
    }

    const inlineR2Btn = target.closest<HTMLElement>('[data-rev-inline-r2]');
    if (inlineR2Btn?.dataset.revInlineR2 && latestCupVm) {
      const tid = inlineR2Btn.dataset.revInlineR2;
      const inp = root.querySelector<HTMLInputElement>(`[data-rev-inline-tds-input="${tid}"]`);
      if (actions.onReadBleRefractometer) {
        void Promise.resolve(actions.onReadBleRefractometer(false)).then((val) => {
          const v = typeof val === 'number' && val > 0 ? val : latestCupVm?.hardware?.lastMeasuredTdsPct;
          if (typeof v === 'number' && Number.isFinite(v) && v > 0 && inp) {
            inp.value = v.toFixed(2);
          }
        });
      }
      return;
    }

    const inlineTdsSaveBtn = target.closest<HTMLElement>('[data-rev-inline-tds-save]');
    if (inlineTdsSaveBtn?.dataset.revInlineTdsSave && latestCupVm) {
      const tid = inlineTdsSaveBtn.dataset.revInlineTdsSave;
      const inp = root.querySelector<HTMLInputElement>(`[data-rev-inline-tds-input="${tid}"]`);
      const tdsVal = inp ? Number(inp.value.trim()) : NaN;
      if (Number.isFinite(tdsVal) && tdsVal > 0 && tdsVal <= 22) {
        const tasting = latestCupVm.tastings.find((x) => x.id === tid);
        let eyPct: number | undefined;
        if (tasting) {
          const solved = solveRefractometerExtraction({
            methodId: (tasting.brew.methodId || 'v60') as BrewMethodId,
            doseG: tasting.brew.doseG && tasting.brew.doseG > 0 ? tasting.brew.doseG : 18,
            waterPouredG: tasting.brew.waterG && tasting.brew.waterG > 0 ? tasting.brew.waterG : 288,
            beverageWeightG: tasting.brew.outG && tasting.brew.outG > 0 ? tasting.brew.outG : undefined,
            tdsPct: tdsVal,
          });
          if (Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0) {
            eyPct = Number(solved.primaryEyPct.toFixed(1));
          }
        }
        actions.onQuickSaveTastingTds?.(tid, Number(tdsVal.toFixed(2)), eyPct);
        actions.onPlayPassportStampThud?.();
        inlineTdsEditId = null;
        renderReviewsExplorer(latestCupVm);
      }
      return;
    }

    const revBrewBtn = target.closest<HTMLElement>('[data-rev-brew-again]');
    if (revBrewBtn?.dataset.revBrewAgain) {
      const tid = revBrewBtn.dataset.revBrewTasting;
      if (tid && actions.onLoadHistoricalTryToBrew) {
        actions.onLoadHistoricalTryToBrew(tid);
      } else {
        actions.onSelectCoffee(revBrewBtn.dataset.revBrewAgain, 'brew');
      }
      return;
    }

    const revDelBtn = target.closest<HTMLElement>('[data-rev-delete-tasting]');
    if (revDelBtn?.dataset.revDeleteTasting && latestCupVm) {
      const tid = revDelBtn.dataset.revDeleteTasting;
      if (confirmDeleteTastingId === tid) {
        confirmDeleteTastingId = null;
        actions.onDeleteTasting?.(tid);
      } else {
        confirmDeleteTastingId = tid;
        renderReviewsExplorer(latestCupVm);
      }
      return;
    }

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
      if (
        modeBtn.dataset.cupMode === 'quick' ||
        modeBtn.dataset.cupMode === 'cva' ||
        modeBtn.dataset.cupMode === 'reviews'
      ) {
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
          syncLiveTdsReadout('quick', cleanTds.toFixed(2));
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

  const renderReviewsExplorer = (vm: UiViewModel): void => {
    const measuredTdsCount = vm.tastings.filter((t) => getTastingMeasuredTdsPct(t) !== null).length;
    reviewsTabBtn.textContent =
      vm.tastings.length > 0 ? `My Tastings (${vm.tastings.length})` : 'My Tastings';
    revCountAllBtn.textContent = `All Cups (${vm.tastings.length})`;
    revCountTdsBtn.textContent = `TDS% (${measuredTdsCount})`;
    if (revSearchInput.value !== reviewSearchQuery) {
      revSearchInput.value = reviewSearchQuery;
    }

    root.querySelectorAll<HTMLElement>('[data-rev-group]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.revGroup === reviewGrouping ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-rev-lens]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.revLens === reviewLens ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-rev-filter]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.revFilter === reviewFilter ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-rev-sort]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.revSort === reviewSort ? 'true' : 'false');
    });

    const bagById = new Map<string, CoffeeBag>();
    for (const c of vm.coffees) {
      bagById.set(c.id, c);
      bagById.set(c.coffeeId, c);
      for (const leg of c.legacyCoffeeIds ?? []) bagById.set(leg, c);
    }

    // BT-204 & BT-213: Top 4 Quick-Answer Summary Strip (Favorite, Least Favorite, Bayesian #1 Region, Highest SCA)
    const allBagSummaries = vm.coffees.map((b) => summarizeBagReviews(b, vm.coffees, vm.tastings));
    const tastedSummaries = allBagSummaries.filter((s) => s.tastingCount >= 1);
    const untastedSummaries = allBagSummaries.filter((s) => s.tastingCount === 0);
    revCountTastedBtn.textContent = `Tasted (${tastedSummaries.length})`;
    revCountUntastedBtn.textContent = `Untasted (${untastedSummaries.length})`;
    revCountUntastedBtn.classList.toggle('kp-hidden', untastedSummaries.length === 0);

    const ratedSummaries = tastedSummaries.filter((s) => s.bestScore0to100 > 0);
    const favSummary = [...ratedSummaries].sort(
      (a, b) => b.bestStars - a.bestStars || b.bestScore0to100 - a.bestScore0to100,
    )[0] ?? null;
    const leastSummary =
      ratedSummaries.length >= 2
        ? [...ratedSummaries].sort(
            (a, b) =>
              (a.bestStars > 0 ? a.bestStars : a.bestScore0to100 / 20) -
              (b.bestStars > 0 ? b.bestStars : b.bestScore0to100 / 20),
          )[0] ?? null
        : null;
    const topScaSummary =
      [...tastedSummaries]
        .filter((s) => s.bestCva !== null)
        .sort((a, b) => (b.bestCva ?? 0) - (a.bestCva ?? 0))[0] ?? null;

    // BT-213: Bayesian shrinkage winner (n * avgStars + 2.5 * 3.6) / (n + 2.5), preferring n >= 2 when available
    const regionTotals = new Map<string, { starSum: number; n: number }>();
    for (const t of vm.tastings) {
      const st = getTastingStarRating(t);
      const sc = getTastingUnifiedScore0to100(t);
      const starsEq = st > 0 ? st : sc > 0 ? sc / 20 : 0;
      if (starsEq <= 0) continue;
      const b = bagById.get(t.coffeeId);
      const regLbl = buildCountryRegionLabel(b, t.coffee.origin, t.coffee.region);
      if (!regLbl) continue;
      const prev = regionTotals.get(regLbl) ?? { starSum: 0, n: 0 };
      prev.starSum += starsEq;
      prev.n += 1;
      regionTotals.set(regLbl, prev);
    }
    const allRegCandidates = [...regionTotals.entries()].map(([lbl, v]) => {
      const avgStars = v.starSum / v.n;
      const bayesStars = (v.n * avgStars + 2.5 * 3.6) / (v.n + 2.5);
      return { lbl, avgStars, bayesStars, n: v.n };
    });
    const multiCupRegs = allRegCandidates.filter((r) => r.n >= 2);
    const regPool = multiCupRegs.length > 0 ? multiCupRegs : allRegCandidates;
    const topRegionEntry =
      [...regPool].sort((a, b) => b.bayesStars - a.bayesStars || b.n - a.n)[0] ?? null;

    revQuickStripEl.innerHTML = `
      <button type="button" class="bt-rev-quick-tile" data-rev-quick-jump="favorite" data-rev-quick-query="${escapeHtml(favSummary?.bag.name ?? '')}">
        <span class="bt-rev-quick-tile__k">${renderUiIcon('starFilled', { size: 13 })} Favorite Coffee</span>
        <strong class="bt-rev-quick-tile__v">${escapeHtml(favSummary ? favSummary.bag.name : 'Rate a cup')}</strong>
        <span class="bt-rev-quick-tile__sub bt-tnum">${favSummary ? `${favSummary.bestStars > 0 ? `★ ${favSummary.bestStars.toFixed(1)}` : `${Math.round(favSummary.bestScore0to100)} pts`} · ${favSummary.tastingCount} ${favSummary.tastingCount === 1 ? 'cup' : 'cups'}` : 'Highest rated'}</span>
      </button>
      <button type="button" class="bt-rev-quick-tile" data-rev-quick-jump="least" data-rev-quick-query="${escapeHtml(leastSummary?.bag.name ?? '')}">
        <span class="bt-rev-quick-tile__k">${renderUiIcon('dialIn', { size: 13 })} Least Favorite</span>
        <strong class="bt-rev-quick-tile__v">${escapeHtml(leastSummary ? leastSummary.bag.name : 'Needs 2+ rated')}</strong>
        <span class="bt-rev-quick-tile__sub bt-tnum">${leastSummary ? `${leastSummary.bestStars > 0 ? `★ ${leastSummary.bestStars.toFixed(1)}` : `${Math.round(leastSummary.bestScore0to100)} pts`} · Review` : 'Lowest rated'}</span>
      </button>
      <button type="button" class="bt-rev-quick-tile" data-rev-quick-jump="region" data-rev-quick-query="${escapeHtml(topRegionEntry?.lbl.split(' · ')[0] ?? '')}">
        <span class="bt-rev-quick-tile__k">${renderUiIcon('brewer', { size: 13 })} #1 Loved Region</span>
        <strong class="bt-rev-quick-tile__v">${escapeHtml(topRegionEntry ? topRegionEntry.lbl : 'Add origins')}</strong>
        <span class="bt-rev-quick-tile__sub bt-tnum">${topRegionEntry ? `★ ${topRegionEntry.avgStars.toFixed(1)} · ${topRegionEntry.n} ${topRegionEntry.n === 1 ? 'cup' : 'cups'}` : 'Top terroir'}</span>
      </button>
      <button type="button" class="bt-rev-quick-tile" data-rev-quick-jump="sca" data-rev-quick-query="${escapeHtml(topScaSummary?.bag.name ?? '')}">
        <span class="bt-rev-quick-tile__k">${renderUiIcon('refractometerPrism', { size: 13 })} Highest Cupping</span>
        <strong class="bt-rev-quick-tile__v">${escapeHtml(topScaSummary ? topScaSummary.bag.name : 'Log SCA score')}</strong>
        <span class="bt-rev-quick-tile__sub bt-tnum">${topScaSummary?.bestCva ? `SCA ${topScaSummary.bestCva.toFixed(1)} / 100` : '100-pt CVA'}</span>
      </button>
    `;

    const q = reviewSearchQuery.trim().toLowerCase();

    const renderInlineTdsBox = (t: TastingRecord): string => {
      if (inlineTdsEditId !== t.id) return '';
      const curTds = getTastingMeasuredTdsPct(t);
      return `
        <div class="bt-rev-inline-tds" data-rev-inline-tds-box="${escapeHtml(t.id)}">
          <input class="kp-input kp-tnum bt-rev-inline-tds__input" type="number" min="0.4" max="20" step="0.01" placeholder="e.g. 1.38" value="${curTds !== null ? curTds.toFixed(2) : ''}" data-rev-inline-tds-input="${escapeHtml(t.id)}" aria-label="Enter measured TDS percentage" />
          <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-rev-inline-r2="${escapeHtml(t.id)}">Read R2</button>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-rev-inline-tds-save="${escapeHtml(t.id)}">Save TDS</button>
        </div>
      `;
    };

    const renderTastingMetricsRow = (t: TastingRecord): string => {
      const stars = getTastingStarRating(t);
      const cva = getTastingCvaScore(t);
      const tds = getTastingMeasuredTdsPct(t);
      const ey = getTastingEffectiveEyPct(t);
      const isEsp = t.brew.methodId === 'espresso' || (tds !== null && tds >= 4.5);
      const zone = tds !== null && ey !== null ? describeTdsEyZone(tds, ey, isEsp) : '';
      const showStars = reviewLens === 'both' || reviewLens === 'stars';
      const showSca = reviewLens === 'both' || reviewLens === 'sca';
      return `
        <div class="bt-rev-badges bt-tnum">
          ${showStars && stars > 0 ? `<span class="bt-rev-badge bt-rev-badge--star">${renderUiIcon('starFilled', { size: 12 })} ${stars.toFixed(1)} / 5</span>` : ''}
          ${showSca && cva !== null ? `<span class="bt-rev-badge bt-rev-badge--sca">SCA ${cva.toFixed(1)}</span>` : ''}
          ${t.dialIn.locked ? '<span class="bt-rev-badge bt-rev-badge--gold">GOLD</span>' : ''}
          ${
            tds !== null
              ? `<span class="bt-rev-badge bt-rev-badge--tds">&#9670; ${tds.toFixed(2)}% TDS${ey !== null ? ` &middot; ${ey.toFixed(1)}% EY` : ''}${zone ? ` &middot; ${escapeHtml(zone)}` : ''}</span>`
              : ''
          }
        </div>
      `;
    };

    if (reviewGrouping === 'by_coffee') {
      const basePool = reviewFilter === 'untasted' ? untastedSummaries : tastedSummaries;
      const summaries = basePool.filter((s) => {
        if (reviewFilter === 'measured_tds' && s.latestMeasuredTdsPct === null) return false;
        if (reviewFilter === 'gold' && !s.hasGold) return false;
        if (reviewFilter !== 'untasted') {
          if (reviewLens === 'sca' && s.bestCva === null) return false;
          if (reviewLens === 'stars' && s.bestStars <= 0) return false;
        }
        if (!q) return true;
        const hay = [
          s.bag.name,
          s.bag.roaster,
          s.originClean,
          s.regionClean,
          s.bag.process,
          s.bag.bagNotesRaw,
          ...s.tastings.flatMap((t) => [t.brew.methodRaw, t.generalNotes ?? '', ...getTastingFlavors(t)]),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });

      summaries.sort((a, b) => {
        if (reviewSort === 'low_stars') {
          const sa = a.bestStars > 0 ? a.bestStars : 99;
          const sb = b.bestStars > 0 ? b.bestStars : 99;
          return sa - sb || a.bestScore0to100 - b.bestScore0to100;
        }
        if (reviewSort === 'high_sca') {
          return (b.bestCva ?? -1) - (a.bestCva ?? -1) || b.bestScore0to100 - a.bestScore0to100;
        }
        if (reviewSort === 'low_sca') {
          const ca = a.bestCva ?? 999;
          const cb = b.bestCva ?? 999;
          return ca - cb || a.bestScore0to100 - b.bestScore0to100;
        }
        if (reviewSort === 'high_tds') {
          return (b.latestMeasuredTdsPct ?? -1) - (a.latestMeasuredTdsPct ?? -1) || b.bestScore0to100 - a.bestScore0to100;
        }
        if (reviewSort === 'recent') {
          return b.latestDate.localeCompare(a.latestDate);
        }
        if (reviewSort === 'origin') {
          return `${a.originClean} ${a.regionClean}`.localeCompare(`${b.originClean} ${b.regionClean}`);
        }
        if (reviewSort === 'most_tasted') {
          return b.tastingCount - a.tastingCount || b.bestScore0to100 - a.bestScore0to100;
        }
        // high_stars default (Favorite)
        return (
          b.bestStars - a.bestStars ||
          b.bestScore0to100 - a.bestScore0to100 ||
          Number(b.hasGold) - Number(a.hasGold) ||
          b.tastingCount - a.tastingCount
        );
      });

      revSummaryEl.textContent =
        reviewFilter === 'untasted'
          ? `Showing ${summaries.length} untasted ${summaries.length === 1 ? 'bag' : 'bags'} waiting for their first cup`
          : `Showing ${summaries.length} tasted ${summaries.length === 1 ? 'coffee' : 'coffees'} across ${vm.tastings.length} tastings · ${measuredTdsCount} with TDS%`;

      if (summaries.length === 0) {
        revListEl.innerHTML =
          '<p class="kp-hint">No saved coffees match your filter yet. Clear search or switch lens above to view all coffees.</p>';
        return;
      }

      revListEl.innerHTML = summaries
        .map((s, rankIdx) => {
          const terroir = [
            buildCountryRegionLabel(s.bag),
            s.elevationM ? `${s.elevationM.toLocaleString()}m` : '',
            s.bag.process && s.bag.process !== 'unknown' ? formatProcessLabel(s.bag.process) : '',
          ]
            .filter(Boolean)
            .join(' · ');

          // s.tastings is already chronologically sorted earliest -> latest (`Try #1 .. Try #N`)!
          const tryList = s.tastings;
          const savedIdx = reviewTryIndexByCoffeeId.get(s.bag.id);
          const activeTryIdx =
            tryList.length === 0
              ? -1
              : savedIdx !== undefined && savedIdx < tryList.length
                ? savedIdx
                : tryList.length - 1;
          const activeTry = activeTryIdx >= 0 ? tryList[activeTryIdx] : null;
          const trySpecs = activeTry
            ? [
                activeTry.brew.methodRaw || activeTry.brew.methodId,
                activeTry.brew.grindSetting || (activeTry.brew.grindTargetUm ? `${Math.round(activeTry.brew.grindTargetUm)} µm` : ''),
                typeof activeTry.brew.tempF === 'number'
                  ? formatTemp(activeTry.brew.tempF, activeTry.brew.tempC ?? ((activeTry.brew.tempF - 32) * 5) / 9, vm.tempUnit)
                  : '',
                activeTry.cuppingDate || activeTry.savedAt.slice(0, 10),
              ]
                .filter(Boolean)
                .join(' · ')
            : '';
          const flavors = activeTry
            ? getTastingFlavors(activeTry)
            : normalizeBagNotes(s.bag.bagNotes, s.bag.bagNotesRaw, 4);

          const progSummary =
            tryList.length > 1
              ? (() => {
                  const firstS = getTastingStarRating(tryList[0]);
                  const lastS = getTastingStarRating(tryList[tryList.length - 1]);
                  return firstS > 0 && lastS > 0
                    ? `Try #1 (${firstS.toFixed(1)}★) → Try #${tryList.length} (${lastS.toFixed(1)}★)`
                    : `${tryList.length} chronological tries`;
                })()
              : '';

          return `
            <article class="bt-review-card" data-rev-coffee-card="${escapeHtml(s.bag.id)}">
              <div class="bt-review-card__head">
                <div class="bt-review-card__titles">
                  <div class="bt-review-card__kicker bt-tnum">
                    <span class="bt-rev-rank">#${rankIdx + 1}</span>
                    <span>${escapeHtml(s.bag.roaster || 'Specialty Roaster')}</span>
                    <span>&middot; ${s.tastingCount} ${s.tastingCount === 1 ? 'tasting' : 'tastings'}</span>
                    ${s.palateMatchPct !== null ? `<span class="bt-rev-match">${s.palateMatchPct}% Match</span>` : ''}
                  </div>
                  <h3>${escapeHtml(s.bag.name || 'Untitled Coffee')}</h3>
                  ${terroir ? `<div class="bt-review-card__terroir bt-tnum">${escapeHtml(terroir)}</div>` : ''}
                </div>
                <div class="bt-review-card__top-score bt-tnum">
                  ${(reviewLens === 'both' || reviewLens === 'stars') && s.bestStars > 0 ? `<span class="bt-rev-score-big">${renderUiIcon('starFilled', { size: 14 })} ${s.bestStars.toFixed(1)}</span>` : ''}
                  ${(reviewLens === 'both' || reviewLens === 'sca') && s.bestCva !== null ? `<span class="bt-rev-score-sub">SCA ${s.bestCva.toFixed(1)}</span>` : ''}
                  ${s.avgStars > 0 && s.tastingCount > 1 ? `<span class="kp-hint">Avg ${s.avgStars.toFixed(1)}</span>` : ''}
                  ${s.bestStars === 0 && s.bestCva === null ? '<span class="kp-hint">Unrated</span>' : ''}
                </div>
              </div>

              ${progSummary ? `<div class="bt-review-card__prog bt-tnum">${escapeHtml(progSummary)}</div>` : ''}

              ${
                tryList.length > 1
                  ? `<div class="bt-rev-try-stepper bt-tnum" role="group" aria-label="Switch between ${tryList.length} chronological tastings for ${escapeHtml(s.bag.name || 'coffee')}">
                      <div class="bt-rev-step-dots">
                        ${tryList
                          .map(
                            (_t, ti) =>
                              `<button type="button" class="bt-rev-step-pill ${ti === activeTryIdx ? 'is-active' : ''}" data-rev-try-step="${ti}" data-rev-try-coffee="${escapeHtml(s.bag.id)}" aria-pressed="${ti === activeTryIdx ? 'true' : 'false'}">Try #${ti + 1}</button>`,
                          )
                          .join('')}
                      </div>
                      <div class="bt-rev-try-active-head">
                        Try #${activeTryIdx + 1} of ${tryList.length} &middot; ${escapeHtml(activeTry?.cuppingDate || activeTry?.savedAt.slice(0, 10) || '')}
                      </div>
                    </div>`
                  : ''
              }

              ${activeTry ? renderTastingMetricsRow(activeTry) : ''}
              ${trySpecs ? `<div class="bt-review-card__specs bt-tnum">${escapeHtml(trySpecs)}</div>` : ''}
              ${flavors.length > 0 ? `<div class="bt-review-card__flavors">Notes: ${escapeHtml(flavors.join(' · '))}</div>` : ''}
              ${activeTry?.generalNotes?.trim() ? `<p class="bt-review-card__notes">&ldquo;${escapeHtml(activeTry.generalNotes.trim())}&rdquo;</p>` : ''}
              ${activeTry ? renderInlineTdsBox(activeTry) : ''}

              <div class="bt-review-card__actions">
                ${
                  activeTry
                    ? `<button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-rev-inline-tds-open="${escapeHtml(activeTry.id)}">${getTastingMeasuredTdsPct(activeTry) !== null ? 'Edit TDS %' : '+ Add TDS %'}</button>
                       <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-cup-edit-tasting="${escapeHtml(activeTry.id)}">Edit Full Cup</button>`
                    : ''
                }
                <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-rev-brew-again="${escapeHtml(s.bag.id)}" ${activeTry ? `data-rev-brew-tasting="${escapeHtml(activeTry.id)}"` : ''}>Brew Again &rarr;</button>
                ${
                  activeTry && actions.onDeleteTasting
                    ? `<button type="button" class="bt-btn bt-btn--compact ${confirmDeleteTastingId === activeTry.id ? 'bt-btn--danger-confirm' : 'bt-btn--text'}" data-rev-delete-tasting="${escapeHtml(activeTry.id)}">${confirmDeleteTastingId === activeTry.id ? 'Confirm Delete?' : 'Delete'}</button>`
                    : ''
                }
              </div>
            </article>
          `;
        })
        .join('');
      return;
    }

    // All individual cups view (chronologically numbered Try #1 = earliest .. Try #N = latest!)
    const tryIndexMap = buildChronologicalTryNumberMap(vm.tastings);
    const totalByCoffee = new Map<string, number>();
    for (const t of vm.tastings) {
      totalByCoffee.set(t.coffeeId, (totalByCoffee.get(t.coffeeId) ?? 0) + 1);
    }

    const enriched = vm.tastings
      .map((t) => {
        const bag = bagById.get(t.coffeeId) ?? null;
        const originClean = resolveBagOriginClean(bag) || (t.coffee.origin && t.coffee.origin !== 'unknown' ? t.coffee.origin : '');
        const regionClean = resolveBagRegionClean(bag) || t.coffee.region || '';
        const elevationM = parseElevationMeters(bag) ?? (typeof t.coffee.elevationM === 'number' ? t.coffee.elevationM : null);
        return {
          t,
          bag,
          tryNum: tryIndexMap.get(t.id) ?? 1,
          coffeeCupCount: totalByCoffee.get(t.coffeeId) ?? 1,
          stars: getTastingStarRating(t),
          cva: getTastingCvaScore(t),
          score: getTastingUnifiedScore0to100(t),
          tds: getTastingMeasuredTdsPct(t),
          originClean,
          regionClean,
          elevationM,
          dateStr: t.cuppingDate || t.savedAt.slice(0, 10),
        };
      })
      .filter((item) => {
        if (reviewLens === 'stars' && item.stars <= 0) return false;
        if (reviewLens === 'sca' && item.cva === null) return false;
        if (reviewFilter === 'measured_tds' && item.tds === null) return false;
        if (reviewFilter === 'gold' && !item.t.dialIn.locked) return false;
        if (!q) return true;
        const hay = [
          item.bag?.name ?? item.t.coffee.coffeeName,
          item.bag?.roaster ?? item.t.coffee.roaster,
          item.originClean,
          item.regionClean,
          item.t.brew.methodRaw,
          item.t.brew.methodId,
          item.t.generalNotes ?? '',
          ...getTastingFlavors(item.t),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });

    enriched.sort((a, b) => {
      if (reviewSort === 'low_stars') {
        const sa = a.stars > 0 ? a.stars : 99;
        const sb = b.stars > 0 ? b.stars : 99;
        return sa - sb || a.score - b.score;
      }
      if (reviewSort === 'high_sca') return (b.cva ?? -1) - (a.cva ?? -1) || b.score - a.score;
      if (reviewSort === 'low_sca') return (a.cva ?? 999) - (b.cva ?? 999) || a.score - b.score;
      if (reviewSort === 'high_tds') return (b.tds ?? -1) - (a.tds ?? -1) || b.dateStr.localeCompare(a.dateStr);
      if (reviewSort === 'recent') return b.dateStr.localeCompare(a.dateStr) || b.t.savedAt.localeCompare(a.t.savedAt);
      if (reviewSort === 'origin') return `${a.originClean} ${a.regionClean}`.localeCompare(`${b.originClean} ${b.regionClean}`);
      if (reviewSort === 'most_tasted') return b.coffeeCupCount - a.coffeeCupCount || b.score - a.score;
      return b.stars - a.stars || b.score - a.score || b.dateStr.localeCompare(a.dateStr);
    });

    revSummaryEl.textContent = `Showing ${enriched.length} of ${vm.tastings.length} individual tastings · ${measuredTdsCount} with measured TDS%`;

    if (enriched.length === 0) {
      revListEl.innerHTML =
        '<p class="kp-hint">No tastings match that filter yet. Log a Quick Taste or Full SCA Cupping, or switch filters above.</p>';
      return;
    }

    revListEl.innerHTML = enriched
      .slice(0, 60)
      .map((item) => {
        const { t, bag } = item;
        const name = bag?.name || t.coffee.coffeeName || 'Untitled Coffee';
        const roaster = bag?.roaster || t.coffee.roaster || 'Specialty Roaster';
        const terroir = [
          buildCountryRegionLabel(bag, t.coffee.origin, t.coffee.region),
          item.elevationM ? `${item.elevationM.toLocaleString()}m` : '',
          t.coffee.process && t.coffee.process !== 'unknown' ? formatProcessLabel(t.coffee.process) : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const brewLine = [
          t.brew.methodRaw || t.brew.methodId,
          t.brew.grindSetting || (t.brew.grindTargetUm ? `${Math.round(t.brew.grindTargetUm)} µm` : ''),
          typeof t.brew.tempF === 'number'
            ? formatTemp(t.brew.tempF, t.brew.tempC ?? ((t.brew.tempF - 32) * 5) / 9, vm.tempUnit)
            : '',
          typeof t.brew.doseG === 'number' && typeof t.brew.waterG === 'number'
            ? `${t.brew.doseG.toFixed(1)}g : ${Math.round(t.brew.waterG)}g`
            : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const flavors = getTastingFlavors(t);

        return `
          <article class="bt-review-card" data-rev-tasting-card="${escapeHtml(t.id)}">
            <div class="bt-review-card__head">
              <div class="bt-review-card__titles">
                <div class="bt-review-card__kicker bt-tnum">
                  <span>${escapeHtml(roaster)}</span>
                  <span>&middot; Try #${item.tryNum}</span>
                  <span>&middot; ${escapeHtml(item.dateStr)}</span>
                </div>
                <h3>${escapeHtml(name)}</h3>
                ${terroir ? `<div class="bt-review-card__terroir bt-tnum">${escapeHtml(terroir)}</div>` : ''}
              </div>
            </div>
            ${renderTastingMetricsRow(t)}
            ${brewLine ? `<div class="bt-review-card__specs bt-tnum">${escapeHtml(brewLine)}</div>` : ''}
            ${flavors.length > 0 ? `<div class="bt-review-card__flavors">Notes: ${escapeHtml(flavors.join(' · '))}</div>` : ''}
            ${t.generalNotes?.trim() ? `<p class="bt-review-card__notes">&ldquo;${escapeHtml(t.generalNotes.trim())}&rdquo;</p>` : ''}
            ${renderInlineTdsBox(t)}
            <div class="bt-review-card__actions">
              <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-rev-inline-tds-open="${escapeHtml(t.id)}">${item.tds !== null ? 'Edit TDS %' : '+ Add TDS %'}</button>
              <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-cup-edit-tasting="${escapeHtml(t.id)}">Edit Cup / Add TDS</button>
              <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-rev-brew-again="${escapeHtml(bag?.id ?? t.coffeeId)}" data-rev-brew-tasting="${escapeHtml(t.id)}">Brew Again &rarr;</button>
              ${
                actions.onDeleteTasting
                  ? `<button type="button" class="bt-btn bt-btn--compact ${confirmDeleteTastingId === t.id ? 'bt-btn--danger-confirm' : 'bt-btn--text'}" data-rev-delete-tasting="${escapeHtml(t.id)}">${confirmDeleteTastingId === t.id ? 'Confirm Delete?' : 'Delete'}</button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  };

  const renderPastTastings = (vm: UiViewModel): void => {
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId);
    const ids = new Set<string>(
      coffee ? [coffee.id, coffee.coffeeId, ...(coffee.legacyCoffeeIds ?? [])] : [],
    );
    const matching = sortTastingsChronologicallyAsc(
      vm.tastings.filter((t) => ids.has(t.coffeeId)),
    );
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
        const flavors = getTastingFlavors(t);
        const noteText = (t.generalNotes ?? '').trim();
        const tds = getTastingMeasuredTdsPct(t);
        const ey = getTastingEffectiveEyPct(t);
        return `
          <div class="bt-shop-entry" style="padding:10px 4px;">
            <div class="bt-row bt-row--between">
              <strong class="bt-tnum">Try #${tryNum} &middot; ${escapeHtml(t.brew.methodRaw || t.brew.methodId)}</strong>
              <span class="kp-hint bt-tnum">${escapeHtml(t.cuppingDate || t.savedAt.slice(0, 10))}</span>
            </div>
            <div class="bt-row" style="flex-wrap:wrap;">
              ${
                typeof t.quick.ratingStars === 'number' && t.quick.ratingStars > 0
                  ? `<span class="kp-ticket bt-tnum">${renderUiIcon('starFilled', { size: 13 })} ${t.quick.ratingStars.toFixed(1)} / 5</span>`
                  : ''
              }
              ${
                typeof t.cva.totalScore === 'number' && t.cva.totalScore > 0
                  ? `<span class="kp-ticket kp-ticket--matcha bt-tnum">SCA ${t.cva.totalScore.toFixed(1)}</span>`
                  : ''
              }
              ${
                tds !== null
                  ? `<span class="kp-ticket kp-ticket--cobalt bt-tnum">&#9670; ${tds.toFixed(2)}% TDS${ey !== null ? ` &middot; ${ey.toFixed(1)}% EY` : ''}</span>`
                  : ''
              }
              ${t.dialIn.symptom ? `<span class="kp-ticket">${escapeHtml(t.dialIn.symptom)}</span>` : ''}
            </div>
            ${flavors.length > 0 ? `<div class="kp-hint">Flavors: ${escapeHtml(flavors.join(', '))}</div>` : ''}
            ${noteText ? `<p class="bt-shop-entry__notes">${escapeHtml(noteText)}</p>` : ''}
            <div class="bt-row" style="margin-top:6px;">
              <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-cup-edit-tasting="${escapeHtml(t.id)}">Edit Cup / Add TDS</button>
            </div>
          </div>
        `;
      })
      .join('');
  };

  const update = (vm: UiViewModel): void => {
    latestCupVm = vm;

    // Sprint 16: Honor cross-screen "Edit Cup / Add TDS" & tab-switch handoffs
    try {
      const targetTab = sessionStorage.getItem(CUPPING_TARGET_TAB_SESSION_KEY);
      if (targetTab === 'quick' || targetTab === 'cva' || targetTab === 'reviews') {
        sessionStorage.removeItem(CUPPING_TARGET_TAB_SESSION_KEY);
        mode = targetTab;
        syncModeUi();
      }
      const pendingEditId = sessionStorage.getItem(EDIT_TASTING_SESSION_KEY);
      if (pendingEditId) {
        sessionStorage.removeItem(EDIT_TASTING_SESSION_KEY);
        const match = vm.tastings.find((x) => x.id === pendingEditId);
        if (match) {
          enterEditTastingMode(match, vm);
        }
      }
    } catch {
      // ignore storage errors
    }

    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const nextCoffeeId = coffee?.id ?? vm.activeCoffeeId ?? '';
    // BT-050: Reset cupping draft state cleanly when switching to a different coffee (unless actively editing a saved cup)
    if (!editingTastingId && lastActiveCoffeeId && nextCoffeeId && nextCoffeeId !== lastActiveCoffeeId) {
      resetCuppingDraftState();
    }
    activeCoffeeId = nextCoffeeId;
    if (nextCoffeeId) {
      lastActiveCoffeeId = nextCoffeeId;
    }
    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);
    if (!setupOverrideDirty && !editingTastingId) {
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
    renderReviewsExplorer(vm);
    syncEditBannerUi();
    syncInlineFixPreview();

    const noteKey = `${activeCoffeeId}|${coffee?.bagNotesRaw ?? ''}`;
    if (noteKey !== lastCoffeeNoteKey) {
      lastCoffeeNoteKey = noteKey;
      const bagNotes = coffee ? normalizeBagNotes(coffee.bagNotes, coffee.bagNotesRaw, 6) : [];
      const merged = new Set<string>([...bagNotes, ...FALLBACK_QUICK_FLAVORS]);
      availableQuickFlavors = [...merged].slice(0, 12);
      syncQuickFlavorTickets();
    }

    const activeEl = document.activeElement;
    const userTypingTds = activeEl === quickTdsInput || activeEl === tdsInput || activeEl === eyInput;
    if (
      !userTypingTds &&
      typeof vm.hardware?.lastMeasuredTdsPct === 'number' &&
      Number.isFinite(vm.hardware.lastMeasuredTdsPct) &&
      vm.hardware.lastMeasuredTdsPct > 0 &&
      lastSyncedHwTds !== vm.hardware.lastMeasuredTdsPct
    ) {
      lastSyncedHwTds = vm.hardware.lastMeasuredTdsPct;
      const cleanTds = Number(vm.hardware.lastMeasuredTdsPct.toFixed(2));
      syncLiveTdsReadout('quick', cleanTds.toFixed(2));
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
