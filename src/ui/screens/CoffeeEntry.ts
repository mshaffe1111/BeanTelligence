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
import {
  BAG_TASTING_NOTE_GROUPS,
  BAG_WEIGHT_PRESET_OPTIONS,
  BAG_WEIGHT_PRESETS_G,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  classifyBagFlavorPalette,
  COFFEE_ORIGIN_CATALOG,
  createBlankCoffeeBagDraft,
  ELEVATION_PRESETS_M,
  findOriginCatalogEntry,
  getCoffeeLearningCard,
  getRegionsForOrigin,
  inferCountryFromRegion,
  parseXBloomCardToCoffeeAndRecipe,
  SPECIALTY_VARIETAL_CATALOG,
  splitCombinedOriginAndRegion,
  type ParsedXBloomImport,
  type XBloomRecipeCard,
} from '../../core/index.ts';
import {
  createTactileSelectDropdown,
  type TactileSelectGroup,
} from '../components/TactileSelectDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { BagPhotoScanResult, ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  createCoffeeId,
  escapeHtml,
  formatCoffeeSubtitleMeta,
  formatProcessLabel,
  formatRoastLabel,
  normalizeBagNotes,
} from '../utils/formatters.ts';
import { renderElevationMeterSvg } from '../utils/tactileInstruments.ts';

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

const SPECIALTY_ROASTERS: readonly string[] = [
  'Metric Coffee',
  'Sey Coffee',
  'Onyx Coffee Lab',
  'Black & White Coffee Roasters',
  'DAK Coffee Roasters',
  'Glitch Coffee & Roasters',
  'Manhattan Coffee Roasters',
  'La Cabra',
  'Tim Wendelboe',
  'Counter Culture Coffee',
  'Intelligentsia',
  'Stumptown Coffee Roasters',
  'Passenger Coffee',
  'Prodigal Coffee',
  'Hydrangea Coffee Roasters',
  'Little Wolf Coffee',
  'Verve Coffee Roasters',
  'George Howell Coffee',
  'PERC Coffee',
  'Brandywine Coffee Roasters',
  'Heart Roasters',
  'Sweet Bloom Coffee',
  'Friedhats Coffee',
  'April Coffee Copenhagen',
  'Coffee Collective',
  'Proud Mary Coffee',
  'Monogram Coffee',
  'Tandem Coffee Roasters',
  'Rogue Wave Coffee',
  "Apollon's Gold",
  'Square Mile Coffee',
  'Drop Coffee',
  'Nomad Coffee',
  'Five Elephant',
  'Kurasu Kyoto',
  'Caffe Vita',
];

const ALL_SPECIALTY_REGIONS: ReadonlyArray<{ readonly region: string; readonly country: string }> =
  COFFEE_ORIGIN_CATALOG.flatMap((entry) =>
    entry.regions.map((region) => ({
      region,
      country: entry.country,
    })),
  );

const ELEVATION_QUICK_PRESETS: ReadonlyArray<{
  readonly label: string;
  readonly meters: number | null;
  readonly elevClass: ElevationClass;
}> = [
  { label: 'Not sure', meters: null, elevClass: 'unknown' },
  ...ELEVATION_PRESETS_M.map((p) => ({
    label: `${p.meters}m`,
    meters: p.meters,
    elevClass: p.elevationClass,
  })),
];

const BAG_WEIGHT_PRESET_SET = new Set<number>(BAG_WEIGHT_PRESETS_G);

const MINOR_TITLE_WORDS = new Set(['and', 'of', 'the', 'de', 'del', 'la', 'las', 'los', 'el']);

function foldSearchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .replace(/&/g, ' and ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toCleanTitleCase(text: string, allowAllLower = false): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  if (/^(?:SL|H|F|T|B|C|J|M)\d+$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const isAllCaps = trimmed.length > 3 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
  const isAllLower = allowAllLower && trimmed === trimmed.toLowerCase() && /[a-z]/.test(trimmed);
  if (!isAllCaps && !isAllLower) return trimmed;
  let wordIndex = 0;
  return trimmed.toLowerCase().replace(/(^|[\s\-/(])([a-z]+)/g, (_m, sep: string, word: string) => {
    const idx = wordIndex++;
    if (idx > 0 && MINOR_TITLE_WORDS.has(word)) {
      return `${sep}${word}`;
    }
    return `${sep}${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  });
}

function collapseDoubleLetters(text: string): string {
  return text.replace(/(.)\1+/g, '$1');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, idx) => idx);
  let curr = Array.from({ length: n + 1 }, () => 0);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

const VARIETAL_CANONICAL_MAP = (() => {
  const map = new Map<string, string>();
  const register = (raw: string, canonical: string): void => {
    const key = foldSearchKey(raw);
    if (key && !map.has(key)) map.set(key, canonical);
    const compact = key.replace(/\s+/g, '');
    if (compact && !map.has(compact)) map.set(compact, canonical);
  };
  for (const entry of SPECIALTY_VARIETAL_CATALOG) {
    register(entry.label, entry.label);
    register(entry.id.replace(/_/g, ' '), entry.label);
    for (const part of entry.label.split(/\s*\/\s*/)) {
      if (part.trim().length >= 3) register(part, entry.label);
    }
    for (const alias of entry.aliases) {
      register(alias, entry.label);
    }
  }
  return map;
})();

function normalizeSavedVarietalTokens(rawVarietal: string | undefined): string[] {
  const raw = (rawVarietal ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const fullKey = foldSearchKey(raw);
  if (!fullKey || fullKey === 'unknown' || fullKey === 'n a' || fullKey === 'none') return [];
  const fullHit = VARIETAL_CANONICAL_MAP.get(fullKey) ?? VARIETAL_CANONICAL_MAP.get(fullKey.replace(/\s+/g, ''));
  if (fullHit) return [fullHit];

  const out: string[] = [];
  for (const part of raw.split(/[,;/]+|\s+(?:&|\+|and)\s+/i)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = foldSearchKey(trimmed);
    if (!key || key === 'unknown' || key === 'n a' || key === 'none') continue;
    const hit = VARIETAL_CANONICAL_MAP.get(key) ?? VARIETAL_CANONICAL_MAP.get(key.replace(/\s+/g, ''));
    out.push(hit ?? toCleanTitleCase(trimmed, true));
  }
  return out;
}

const ROASTER_SUFFIX_RE =
  /\s+(?:coffee\s+and\s+roasters|coffee\s+roasters|coffee\s+roaster|coffee\s+lab|coffee\s+co|coffee\s+company|coffee\s+roastery|roasters|roaster|roastery|coffee)$/i;

function roasterCoreKey(name: string): string {
  let key = foldSearchKey(name);
  let prev = '';
  while (key && key !== prev) {
    prev = key;
    const stripped = key.replace(ROASTER_SUFFIX_RE, '').trim();
    if (stripped.length >= 2) key = stripped;
  }
  return key;
}

function areRoasterCoresFuzzyMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  if (minLen >= 5 && collapseDoubleLetters(a) === collapseDoubleLetters(b)) {
    return true;
  }
  if (minLen >= 6 && Math.abs(a.length - b.length) <= 2) {
    const dist = levenshteinDistance(a, b);
    if (dist <= 1) return true;
    if (minLen >= 10 && dist <= 2) return true;
  }
  return false;
}

const CANONICAL_ROASTER_INDEX: ReadonlyArray<{
  readonly display: string;
  readonly norm: string;
  readonly core: string;
}> = SPECIALTY_ROASTERS.map((display) => ({
  display,
  norm: foldSearchKey(display),
  core: roasterCoreKey(display),
}));

function matchSpecialtyRoaster(raw: string): string | null {
  const norm = foldSearchKey(raw);
  if (!norm) return null;
  const core = roasterCoreKey(raw);
  for (const entry of CANONICAL_ROASTER_INDEX) {
    if (entry.norm === norm || entry.core === core) {
      return entry.display;
    }
  }
  for (const entry of CANONICAL_ROASTER_INDEX) {
    if (areRoasterCoresFuzzyMatch(entry.core, core)) {
      return entry.display;
    }
  }
  return null;
}

function buildNormalizedSavedRoasters(coffees: readonly CoffeeBag[]): string[] {
  const counts = new Map<string, { display: string; count: number; mixedCase: boolean }>();
  for (const c of coffees) {
    const raw = (c.roaster ?? '').replace(/\s+/g, ' ').trim();
    if (!raw || raw.toLowerCase() === 'unknown' || raw.toLowerCase() === 'n/a') continue;
    const known = matchSpecialtyRoaster(raw);
    const cleaned = known ?? toCleanTitleCase(raw, true);
    const key = foldSearchKey(cleaned);
    if (!key) continue;
    const isMixed = Boolean(known) || (raw !== raw.toUpperCase() && raw !== raw.toLowerCase());
    const prev = counts.get(key);
    if (prev) {
      prev.count += 1;
      if (isMixed && !prev.mixedCase) {
        prev.display = cleaned;
        prev.mixedCase = true;
      }
    } else {
      counts.set(key, { display: cleaned, count: 1, mixedCase: isMixed });
    }
  }

  const ranked = [...counts.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.mixedCase !== b.mixedCase) return a.mixedCase ? -1 : 1;
    const dupA = (a.display.toLowerCase().match(/(.)\1+/g) ?? []).length;
    const dupB = (b.display.toLowerCase().match(/(.)\1+/g) ?? []).length;
    if (dupA !== dupB) return dupA - dupB;
    if (b.display.length !== a.display.length) return b.display.length - a.display.length;
    return a.display.localeCompare(b.display);
  });

  const clusters: Array<{ display: string; core: string }> = [];
  for (const item of ranked) {
    const core = roasterCoreKey(item.display);
    const existing = clusters.find((cl) => areRoasterCoresFuzzyMatch(cl.core, core));
    if (!existing) {
      clusters.push({ display: item.display, core });
    }
  }

  return clusters.map((c) => c.display).sort((a, b) => a.localeCompare(b));
}

function buildNormalizedSavedVarietals(coffees: readonly CoffeeBag[]): string[] {
  const byKey = new Map<string, string>();
  for (const c of coffees) {
    for (const token of normalizeSavedVarietalTokens(c.varietal)) {
      const key = foldSearchKey(token).replace(/\s+/g, '');
      if (key && !byKey.has(key)) {
        byKey.set(key, token);
      }
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * BT-105: Normalizes dirty legacy vault origins (`"Columbia"`, `"COSTA RICA SANTA ELENA ESTATE"`,
 * `"El Salvador | Don Jaime"`, `"Ethiopia, Yirgacheffe"`) into a clean canonical country name
 * plus an optional extracted sub-region/estate so `Your Saved Origins` stays spotless.
 */
function normalizeSavedOriginAndRegion(
  rawOrigin: string | undefined,
  rawRegion?: string | undefined,
): { country: string; region: string } {
  const cleanRegion = toCleanTitleCase(rawRegion ?? '');
  const raw = (rawOrigin ?? '').replace(/\s+/g, ' ').trim();
  if (!raw || raw.toLowerCase() === 'unknown' || raw.toLowerCase() === 'n/a') {
    const inferred = cleanRegion ? inferCountryFromRegion(cleanRegion) : undefined;
    return { country: inferred ?? '', region: cleanRegion };
  }

  // 1. Pipe-delimited producer/estate suffix (e.g. "El Salvador | Don Jaime")
  if (raw.includes('|')) {
    const parts = raw
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    const firstMatch = findOriginCatalogEntry(parts[0]);
    if (firstMatch) {
      return {
        country: firstMatch.country,
        region: cleanRegion || toCleanTitleCase(parts.slice(1).join(', ')),
      };
    }
  }

  // 2. Canonical delimited Country/Region split (handles "Colombia, Huila", "Kenya (Nyeri)", etc.)
  const split = splitCombinedOriginAndRegion(raw);
  if (split) {
    return {
      country: split.country,
      region: cleanRegion || toCleanTitleCase(split.region),
    };
  }

  // 3. Exact canonical country or alias match (e.g. "Columbia" -> "Colombia", "ETHIOPIA" -> "Ethiopia")
  const exact = findOriginCatalogEntry(raw);
  if (exact) {
    return { country: exact.country, region: cleanRegion };
  }

  // 4. Leading country prefix + unpunctuated estate/region suffix (e.g. "COSTA RICA SANTA ELENA ESTATE")
  const lowRaw = raw.toLowerCase();
  const sortedEntries = [...COFFEE_ORIGIN_CATALOG].sort(
    (a, b) => b.country.length - a.country.length,
  );
  for (const entry of sortedEntries) {
    const candidates = [entry.country, ...entry.aliases].sort((a, b) => b.length - a.length);
    for (const cand of candidates) {
      const cLow = cand.toLowerCase();
      if (cLow.length >= 4 && lowRaw.startsWith(`${cLow} `)) {
        const rest = raw.slice(cand.length).replace(/^[\s,|\-–—:/]+/, '').trim();
        return {
          country: entry.country,
          region: cleanRegion || toCleanTitleCase(rest),
        };
      }
    }
  }

  // 5. Fallback: maybe rawOrigin itself is a region ("Yirgacheffe" / "Huila")
  const inferredFromOrig = inferCountryFromRegion(raw);
  if (inferredFromOrig) {
    return {
      country: inferredFromOrig,
      region: cleanRegion || toCleanTitleCase(raw),
    };
  }

  return { country: toCleanTitleCase(raw), region: cleanRegion };
}

interface EntryUndoSnapshot {
  readonly entryTab: EntryTab;
  readonly editingBag: CoffeeBag | null;
  readonly lastParseResult: AiCoffeeParseResult | null;
  readonly labDrawerOpen: boolean;
  readonly aiPaste: string;
  readonly name: string;
  readonly roaster: string;
  readonly origin: string;
  readonly region: string;
  readonly roastLevel: RoastLevel;
  readonly process: ProcessMethod;
  readonly roastDate: string;
  readonly notes: string;
  readonly varietal: string;
  readonly elevM: string;
  readonly elevClass: ElevationClass;
  readonly weight: string;
  readonly price: string;
  readonly species: CoffeeSpecies;
  readonly decaf: DecafProcess;
  readonly isBlend: boolean;
  readonly isFrozen: boolean;
}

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

  let entryTab: EntryTab = 'manual';
  let editingBag: CoffeeBag | null = null;
  let promptPreviewOpen = false;
  let selectedOrigin = '';
  let selectedRegion = '';
  let selectedRoast: RoastLevel = 'medium_light';
  let selectedProcess: ProcessMethod = 'washed';
  let selectedElevClass: ElevationClass = 'unknown';
  let selectedSpecies: CoffeeSpecies = 'arabica';
  let selectedDecaf: DecafProcess = 'none';
  let isBlend = false;
  let isFrozen = false;
  let labDrawerOpen = false;
  let moreProcessOpen = false;
  let roastLearnOpen = false;
  let processLearnOpen = false;
  let editAiOpen = false;
  let xbloomBarOpen: boolean | null = null;
  let xbloomDrawerOpen = false;
  let decodedXBloomCard: XBloomRecipeCard | null = null;
  let latestPhotoScan: BagPhotoScanResult | null = null;
  let lastParseResult: AiCoffeeParseResult | null = null;
  let latestEntryVm: UiViewModel | null = null;
  let savedRoasters: string[] = [];
  let savedOrigins: string[] = [];
  let savedRegions: string[] = [];
  let savedVarietals: string[] = [];
  let savedNotes: string[] = [];
  let lastSyncedEditingId: string | null = null;
  let confirmDeleteEditing = false;
  let undoSnapshot: EntryUndoSnapshot | null = null;

  root.innerHTML = `
    <div class="bt-screen-head bt-entry-head">
      <div class="bt-entry-title-row">
        <div class="bt-screen-head__copy">
          <h1 data-entry-heading="1">Enter Coffee Beans</h1>
          <p class="kp-hint kp-hidden" data-entry-sub="1"></p>
        </div>
        <div class="bt-entry-head-utils">
          <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-entry-edit-saved-toggle="1" aria-expanded="false">
            <span>Edit Saved</span>
          </button>
          <button type="button" id="bt-entry-start-fresh" class="bt-btn bt-btn--compact bt-btn--mist bt-entry-fresh-btn" data-entry-clear-all="1" aria-label="Start fresh and clear bean fields" title="Start fresh">
            <span>Start Fresh</span>
          </button>
        </div>
      </div>
      <input id="bt-entry-photo-input" class="kp-sr-only" type="file" accept="image/*" capture="environment" />
    </div>

    <div id="bt-entry-input-mode" class="bt-entry-input-mode" data-entry-mode-track="1" role="tablist" aria-label="Choose how to enter your coffee">
      <button type="button" class="bt-entry-input-mode__tab" role="tab" data-entry-tab="ai" aria-pressed="false" aria-selected="false">
        ${renderUiIcon('cameraScan', { size: 17 })}
        <span>Use AI / Label Photo</span>
      </button>
      <button type="button" class="bt-entry-input-mode__tab" role="tab" data-entry-tab="manual" aria-pressed="true" aria-selected="true">
        ${renderUiIcon('edit', { size: 17 })}
        <span>Enter Manually</span>
      </button>
    </div>

    <div class="bt-entry-saved-edit-row kp-hidden" data-entry-saved-wrap="1">
      <span class="kp-label">Pick a Saved Coffee to Edit</span>
      <div data-entry-saved-picker-slot="1"></div>
    </div>

    <div class="bt-entry-photo-card kp-hidden" data-entry-photo-card="1" role="status" aria-live="polite"></div>

    <section id="bt-entry-nfc-uid-banner" class="bt-entry-nfc-banner kp-hidden" data-entry-nfc-banner="1" role="region" aria-label="Scanned xBloom NFC card"></section>

    <section class="bt-entry-xbloom-strip bt-entry-xbloom-body kp-hidden" data-entry-xbloom-body="1" aria-label="xBloom NFC card, Bluetooth pairing, and share link import">
      <div class="bt-entry-xbloom-custom-callout">
        <p class="bt-entry-xbloom-custom-callout__copy">Using your own beans in the Omni Dripper without an xPod NFC card? Enter your bag below and BeanTelligence calculates your exact Omni Grinder Step, RPM burr speed, temp, and multi-pour recipe.</p>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-optimize-xbloom="1">
          ${renderUiIcon('brewerXbloom', { size: 16 })}
          <span>Optimize Custom Beans for xBloom (No Card Needed) &rarr;</span>
        </button>
      </div>
      <div class="bt-entry-xbloom-strip__actions">
        <button type="button" id="bt-entry-connect-xbloom-ble" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-xbloom-ble="1">
          ${renderUiIcon('bluetoothWave', { size: 17 })}
          <span data-entry-xbloom-ble-label="1">Connect xBloom Bluetooth</span>
        </button>
        <button type="button" id="bt-entry-scan-nfc" class="bt-btn bt-btn--compact bt-btn--clay" data-entry-scan-nfc="1">
          ${renderUiIcon('nfcCard', { size: 17 })}
          <span>Scan xBloom NFC Card</span>
        </button>
        <button type="button" id="bt-entry-xbloom-toggle" class="bt-btn bt-btn--compact bt-btn--mist" data-entry-xbloom-toggle="1" aria-expanded="false">
          ${renderUiIcon('brewerXbloom', { size: 17 })}
          <span>Import xBloom Card</span>
          ${renderUiIcon('chevronDown', { size: 15 })}
        </button>
      </div>
      <p class="bt-entry-xbloom-cap" data-entry-nfc-cap="1">Desktop / iOS: Paste xBloom Share Link, JSON, or Pick Reference Card</p>

      <div class="bt-entry-xbloom-drawer kp-hidden" data-entry-xbloom-drawer="1">
        <div class="kp-field">
          <label class="kp-label" for="bt-entry-xbloom-input">xBloom Share Link, Card JSON, or NDEF Hex</label>
          <textarea id="bt-entry-xbloom-input" class="kp-textarea bt-entry-xbloom-input" rows="2" placeholder="Paste xBloom share link, JSON, or NDEF hex..."></textarea>
        </div>
        <div class="bt-row" style="gap:8px;">
          <button type="button" id="bt-entry-xbloom-apply" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-xbloom-apply="1">
            ${renderUiIcon('paste', { size: 16 })}
            <span>Decode &amp; Populate Bag</span>
          </button>
        </div>
        <div class="kp-field">
          <span class="kp-label">Quick Reference xBloom Cards (1-Tap Offline Test)</span>
          <div class="bt-entry-xbloom-presets" data-entry-xbloom-presets="1"></div>
        </div>
        <div class="bt-entry-xbloom-summary kp-hidden" data-entry-xbloom-summary="1" role="status">
          <p class="bt-entry-xbloom-summary__spec bt-tnum" data-entry-xbloom-spec="1"></p>
          <button type="button" id="bt-entry-xbloom-brew" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-xbloom-brew="1">
            ${renderUiIcon('brewerXbloom', { size: 16 })}
            <span>Save &amp; Open in xBloom Studio</span>
            ${renderUiIcon('chevronRight', { size: 15 })}
          </button>
        </div>
        <p class="kp-hint kp-hidden" data-entry-xbloom-feedback="1" role="status"></p>
      </div>
    </section>

    <div class="bt-entry-undo-bar kp-hidden" data-entry-undo-banner="1" role="status" aria-live="polite">
      <span>Coffee form cleared.</span>
      <div class="bt-row" style="gap:6px;flex-wrap:nowrap;">
        <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-entry-undo="1">Undo</button>
        <button type="button" class="bt-icon-action" data-entry-undo-dismiss="1" aria-label="Dismiss undo notice">
          ${renderUiIcon('close', { size: 16 })}
        </button>
      </div>
    </div>

    <div class="bt-ai-dossier-grid kp-hidden" data-entry-ai-pane="1">
      <div class="bt-ai-workshop">
        <div class="bt-ai-photo-hero">
          <button type="button" id="bt-entry-photo-btn" class="bt-btn bt-btn--terracotta bt-entry-photo-wide" data-entry-photo-btn="1" aria-label="Snap or choose coffee label photo">
            ${renderUiIcon('cameraScan', { size: 18 })}
            <span>Snap or Choose Coffee Label Photo</span>
          </button>
          <p class="bt-field-explain">Reads your coffee bag label or xBloom card front and fills the bean details below automatically.</p>
        </div>

        <div class="bt-ai-workshop__head">
          <img src="./art/beanjamin/wave.png" class="bt-bean-companion bt-bean-companion--sm" data-entry-beanjamin="1" alt="Beanjamin" width="54" height="54" decoding="async" />
          <div style="min-width:0;flex:1;">
            <h2>Pull In With AI or Roaster Website Text</h2>
            <p class="bt-field-explain">Copy this prompt, give ChatGPT or Gemini your coffee name or bag photo, and paste its reply below, or paste text straight from any roaster&apos;s web page.</p>
          </div>
        </div>

        <div class="bt-row">
          <button type="button" class="bt-btn bt-btn--clay" data-ai-copy="1">
            ${renderUiIcon('copy', { size: 18 })}
            <span>Step 1: Copy Question for ChatGPT / Gemini</span>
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
          <div class="bt-row bt-row--between" style="align-items:center;">
            <label class="kp-label" for="bt-ai-paste">Step 2: Paste AI Reply or Website Text Here</label>
            <button type="button" class="bt-input-inline-clear" data-clear-input="bt-ai-paste" aria-label="Clear pasted AI text">&times; Clear</button>
          </div>
          <textarea id="bt-ai-paste" class="kp-textarea" placeholder="Paste the reply from ChatGPT, Gemini, or Claude (or text copied straight from the roaster website)..."></textarea>
        </div>

        <div class="bt-row">
          <button type="button" class="bt-btn bt-btn--terracotta" data-ai-parse="1">
            ${renderUiIcon('paste', { size: 18 })}
            <span>Fill Bean Information &rarr;</span>
          </button>
          <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-ai-clear-paste="1">Clear</button>
          <button type="button" id="bt-entry-xbloom-bar" class="bt-btn bt-btn--compact bt-btn--mist" data-entry-xbloom-bar="1" aria-expanded="false">
            ${renderUiIcon('nfcCard', { size: 15 })}
            <span>xBloom NFC / Pod XID</span>
          </button>
        </div>
        <div class="bt-row" style="gap:8px;" data-ai-parse-feedback="1"></div>
      </div>

      <aside class="bt-dossier-tag" aria-label="Live Roaster Spec Dossier" data-ai-dossier-tag="1">
        <div class="bt-dossier-tag__head">
          <span class="bt-dossier-tag__kicker">ROASTER FIELD DOSSIER</span>
          <span class="bt-dossier-tag__stamp bt-tnum" data-dossier-count="1">0 / 8 SLOTS</span>
        </div>
        <div class="bt-dossier-tag__grid" data-dossier-slots="1"></div>
        <p class="bt-dossier-tag__foot">Each spec slot stamps live as your AI reply or roaster text parses.</p>
      </aside>
    </div>

    <form class="bt-stack" data-entry-form="1" novalidate>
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

      <div id="bt-entry-save-mode" class="bt-entry-save-mode" role="group" aria-label="How to use these beans">
        <span class="kp-label">How to Use These Beans</span>
        <div class="bt-sliding-track bt-sliding-track--full">
          <button type="button" class="bt-sliding-track__opt" data-entry-save-mode="quick1" aria-pressed="false">Just Brew 1 Cup (Don&apos;t Save)</button>
          <button type="button" class="bt-sliding-track__opt" data-entry-save-mode="save" aria-pressed="true">Save to My Coffees</button>
        </div>
      </div>

      <div class="bt-bag-flip-stage">
        <div class="bt-bag-flip-card bt-bag-3d-inner" data-bag-preview="1" data-bag-roast="medium_light" data-bag-poster="forest" data-bag-flipped="false" aria-live="polite">
          <div class="bt-bag-label-card bt-pouch bt-bag-face bt-bag-face--front" data-bag-face-front="1">
            <div class="bt-pouch-crimp bt-bag-label-card__top-spine" aria-hidden="true"></div>
            <span class="bt-pouch-notch bt-pouch-notch--l" aria-hidden="true"></span>
            <span class="bt-pouch-notch bt-pouch-notch--r" aria-hidden="true"></span>
            <svg class="bt-bag-label-card__watermark" viewBox="0 0 180 180" aria-hidden="true">
              <path d="M8 148C38 112 68 128 96 96C124 64 148 82 176 54" fill="none" stroke="currentColor" stroke-width="1.6"/>
              <path d="M12 164C44 130 74 144 104 114C132 86 154 102 176 78" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="5 4"/>
              <path d="M30 174C60 146 92 156 122 132C146 112 160 120 176 102" fill="none" stroke="currentColor" stroke-width="1.3"/>
              <path d="M128 118c-8-14-4-32 8-42c12 10 16 28 8 42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
              <circle cx="122" cy="96" r="5" fill="currentColor" opacity="0.45"/>
              <circle cx="144" cy="92" r="4.5" fill="currentColor" opacity="0.45"/>
              <circle cx="136" cy="76" r="4" fill="currentColor" opacity="0.4"/>
            </svg>
            <div class="bt-bag-label-card__band">
              <div class="bt-bag-label-card__stamp-row">
                <span class="bt-bag-label-card__mood" data-preview-mood="1">ADD COFFEE</span>
                <div class="bt-bag-label-card__seals">
                  <svg class="bt-bag-wax-seal" viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
                    <path d="M18 2l3.4 2.4 4.1-.6 1.8 3.7 3.7 1.8-.6 4.1L33 18l-2.6 3.6.6 4.1-3.7 1.8-1.8 3.7-4.1-.6L18 34l-3.4-2.4-4.1.6-1.8-3.7-3.7-1.8.6-4.1L3 18l2.6-3.6-.6-4.1 3.7-1.8 1.8-3.7 4.1.6z" fill="var(--bag-foil, #efe3d5)" stroke="var(--bag-spine, #6e4730)" stroke-width="1.4"/>
                    <circle cx="18" cy="18" r="10.5" fill="none" stroke="var(--bag-spine, #6e4730)" stroke-width="1" stroke-dasharray="2 2"/>
                    <ellipse cx="18" cy="18" rx="4.2" ry="6" fill="var(--bag-spine, #6e4730)" transform="rotate(-18 18 18)"/>
                    <path d="M16.5 13c1.8 2.8 1.8 7.2 0 10" fill="none" stroke="var(--bag-foil, #efe3d5)" stroke-width="1.2" stroke-linecap="round" transform="rotate(-18 18 18)"/>
                  </svg>
                  <span class="bt-bag-label-card__spec bt-tnum" data-preview-spec-badge="1">Med-Light</span>
                </div>
              </div>
              <div class="bt-bag-roaster-row">
                <label class="kp-sr-only" for="bt-bag-roaster">Roaster</label>
                <div class="bt-input-clear-wrap">
                  <input id="bt-bag-roaster" class="bt-bag-label-card__roaster-input" type="text" list="bt-known-roasters" placeholder="ROASTER (optional)" />
                  <button type="button" class="bt-field-x-btn kp-hidden" data-clear-input="bt-bag-roaster" aria-label="Clear roaster name">&times;</button>
                </div>
                <datalist id="bt-known-roasters" data-roaster-datalist="1"></datalist>
                <div class="bt-bag-roaster-pick" data-roaster-dropdown-slot="1"></div>
              </div>
              <p class="bt-field-explain bt-field-explain--tight">Who roasted the beans (e.g. Onyx, Zoka, Counter Culture). Optional.</p>
            </div>
            <div class="bt-bag-label-card__body">
              <label class="kp-sr-only" for="bt-bag-name">Coffee Name</label>
              <div class="bt-input-clear-wrap">
                <input id="bt-bag-name" class="bt-bag-label-card__name-input" type="text" list="bt-known-coffees" placeholder="Coffee Name (e.g. Onyx Geometry)" />
                <button type="button" class="bt-field-x-btn kp-hidden" data-clear-input="bt-bag-name" aria-label="Clear coffee name">&times;</button>
              </div>
              <p class="bt-field-explain bt-field-explain--tight">The bean or blend name on the front of the label (leave blank for a quick 1-off cup).</p>
              <datalist id="bt-known-coffees" data-coffee-datalist="1"></datalist>
              <div class="bt-row bt-row--between" style="flex-wrap:nowrap;gap:8px;align-items:center;">
                <div class="bt-bag-label-card__meta bt-tnum" data-preview-meta="1">Washed · Origin optional</div>
                <button type="button" id="bt-flip-bag-card" class="bt-bag-flip-btn bt-bag-flip-btn--quiet" data-lab-drawer-btn="1" aria-expanded="false">
                  <span data-bag-flip-label="1">Spec Preview &#8635;</span>
                </button>
              </div>
              <div class="bt-bag-label-card__notes" data-preview-notes="1"></div>
            </div>
          </div>

          <div class="bt-bag-face bt-bag-face--back" data-bag-face-back="1" aria-hidden="true">
            <div class="bt-bag-back-face__head">
              <span class="bt-bag-back-face__kicker">ROASTER SPEC PREVIEW</span>
              <button type="button" class="bt-bag-flip-btn bt-bag-flip-btn--back" data-lab-drawer-btn="1" aria-expanded="false">
                <span>&larr; Front Preview</span>
              </button>
            </div>
            <div data-bag-back-elev="1"></div>
            <div class="bt-bag-back-face__grid bt-tnum" data-bag-back-specs="1"></div>
          </div>
        </div>
      </div>

      <div class="bt-form-card" data-bag-front-fields="1">
        <div class="kp-field">
          <span class="kp-label">Caffeine</span>
          <p class="bt-field-explain">Decaf beans are more porous and extract fast: we lower water temp and pour gentler so your cup stays sweet.</p>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Regular, Decaf, or Half-Caf coffee">
            <button type="button" class="bt-sliding-track__opt" data-entry-caff-quick="regular" aria-pressed="true">Regular</button>
            <button type="button" class="bt-sliding-track__opt" data-entry-caff-quick="decaf" aria-pressed="false">Decaf</button>
            <button type="button" class="bt-sliding-track__opt" data-entry-caff-quick="half_caf" aria-pressed="false">Half-Caf</button>
          </div>
        </div>

        <div class="kp-field">
          <div class="bt-row bt-row--between">
            <div class="bt-row" style="gap:6px;">
              <span class="kp-label">Roast Level</span>
              <button type="button" id="bt-entry-roast-learn-btn" class="bt-learn-inline-btn" data-entry-learn-toggle="roast" aria-expanded="false">
                ${renderUiIcon('info', { size: 14 })}
                <span>More</span>
              </button>
            </div>
            <button type="button" class="kp-ticket kp-ticket--btn" data-roast-unknown="1" aria-pressed="false">Not sure</button>
          </div>
          <p class="bt-field-explain">Lighter roasts are dense and need hotter water (203&ndash;208&deg;F) to unlock sweetness; darker roasts brew cooler (188&ndash;196&deg;F) to avoid bitterness.</p>
          <div class="bt-entry-learn-note kp-hidden" data-entry-learn-panel="roast" role="region" aria-label="Roast level plain-English guide">
            <img src="./art/beanjamin/wave.png" class="bt-bean-companion bt-bean-companion--sm" alt="Beanjamin" width="44" height="44" decoding="async" />
            <div class="bt-entry-learn-note__copy">
              <strong>Light = Fruit &amp; Florals &middot; Medium = Sweet Caramel &middot; Dark = Rich Cocoa</strong>
              <p class="kp-hint">Light roasts preserve bright berry and floral character (and like hotter water). Medium roasts taste cozy and balanced, while dark roasts bring deep chocolate notes and taste smoother slightly cooler.</p>
            </div>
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
          <div class="bt-row bt-row--between">
            <span class="kp-label">Processing Method</span>
            <button type="button" id="bt-entry-process-learn-btn" class="bt-learn-inline-btn" data-entry-learn-toggle="process" aria-expanded="false" title="What's Washed vs. Natural vs. Honey?">
              ${renderUiIcon('info', { size: 14 })}
              <span>More</span>
            </button>
          </div>
          <p class="bt-field-explain">How the coffee cherry was dried: Washed = clean &amp; crisp &middot; Natural = dried in the fruit for berry sweetness &middot; Honey = dried with fruit nectar (no bee honey!) &middot; Anaerobic = sealed tank for bold fruit &amp; spice.</p>
          <div class="bt-entry-learn-note kp-hidden" data-entry-learn-panel="process" role="region" aria-label="Process method plain-English guide">
            <img src="./art/beanjamin/mug.png" class="bt-bean-companion bt-bean-companion--sm" alt="Beanjamin" width="44" height="44" decoding="async" />
            <div class="bt-entry-learn-note__copy">
              <strong>How the coffee fruit was dried around the bean</strong>
              <p class="kp-hint"><strong>Washed:</strong> ${escapeHtml(getCoffeeLearningCard('process_washed')?.plainTitle ?? 'Crisp and sparkling clarity.')}</p>
              <p class="kp-hint"><strong>Natural:</strong> ${escapeHtml(getCoffeeLearningCard('process_natural')?.plainTitle ?? 'Jammy berry-sweet dried in the whole cherry.')}</p>
              <p class="kp-hint"><strong>Honey:</strong> ${escapeHtml(getCoffeeLearningCard('process_honey')?.plainTitle ?? 'Zero bee honey added! Sticky fruit nectar left on the bean.')}</p>
              <p class="kp-hint"><strong>Anaerobic:</strong> ${escapeHtml(getCoffeeLearningCard('process_fermented')?.plainTitle ?? 'Sealed-tank fruit and spice aromatics.')}</p>
            </div>
          </div>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Process method">
            ${PROCESS_OPTIONS.map(
              (proc) =>
                `<button type="button" class="kp-rocker__key ${PRIMARY_PROCESS_IDS.has(proc.id) ? '' : 'kp-hidden'}" data-entry-process="${proc.id}" ${PRIMARY_PROCESS_IDS.has(proc.id) ? '' : 'data-extra-proc="1"'} aria-pressed="${proc.id === selectedProcess ? 'true' : 'false'}">${proc.label}</button>`,
            ).join('')}
            <button type="button" class="kp-rocker__key" data-proc-more="1" aria-expanded="false">+ More</button>
          </div>
        </div>

        <div class="kp-field">
          <div class="bt-row bt-row--between">
            <label class="kp-label" for="bt-bag-notes">Flavor Notes on Label</label>
            <div data-notes-dropdown-slot="1"></div>
          </div>
          <p class="bt-field-explain">Natural tasting notes printed by the roaster (not added syrups!). Helps match your best brewer and ratio.</p>
          <div class="bt-entry-flavor-chips" role="group" aria-label="Quick flavor notes">
            ${['Chocolate', 'Berry', 'Citrus', 'Floral', 'Caramel', 'Stone Fruit', 'Nutty', 'Spiced']
              .map(
                (note) =>
                  `<button type="button" class="bt-quick-trait-btn" data-entry-quick-note="${note}" aria-pressed="false">${note}</button>`,
              )
              .join('')}
          </div>
          <input id="bt-bag-notes" class="kp-input" type="text" placeholder="e.g. Peach, Jasmine, Honey" />
        </div>
      </div>

      <div class="bt-form-card bt-bag-back-sheet" data-lab-drawer="1">
        <div class="bt-row bt-row--between" style="padding-bottom:6px;box-shadow:inset 0 -1px 0 var(--hairline);">
          <strong style="font-family:var(--font-display);font-size:1.02rem;">Extra Bean Details &amp; $ Spend (All Optional)</strong>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-origin">Origin Country</label>
            <p class="bt-field-explain">Where it grew (e.g. Ethiopia, Colombia). High-fines origins like Ethiopia automatically get gentler pours so your paper filter never clogs.</p>
            <div data-origin-dropdown-slot="1"></div>
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-region">Region</label>
            <p class="bt-field-explain">Specific growing area or town if printed on the bag (e.g. Yirgacheffe, Huila).</p>
            <div data-region-dropdown-slot="1"></div>
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Growing Elevation</span>
          <p class="bt-field-explain">Mountain height printed on the label (like &lsquo;1,950 MASL&rsquo; = meters). Higher-mountain beans grow denser and handle hotter water.</p>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Elevation presets">
            ${ELEVATION_QUICK_PRESETS.map(
              (p) =>
                `<button type="button" class="kp-rocker__key bt-tnum" data-elev-preset="${p.meters ?? ''}" data-elev-preset-class="${p.elevClass}" aria-pressed="${p.elevClass === 'unknown' ? 'true' : 'false'}">${escapeHtml(p.label)}</button>`,
            ).join('')}
          </div>
          <label class="kp-sr-only" for="bt-bag-elev-m">Exact Elevation in meters</label>
          <input id="bt-bag-elev-m" class="kp-input kp-tnum" style="margin-top:6px;" type="number" min="100" max="3500" step="50" placeholder="Exact elevation in meters (e.g. 1950)" />
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-bag-roast-date">Roast Date</label>
            <p class="bt-field-explain">The date it was roasted (not &lsquo;Best By&rsquo;). Super-fresh beans under 7 days hold extra CO2 gas and get a longer 45s bloom.</p>
            <input id="bt-bag-roast-date" class="kp-input kp-tnum" type="date" />
          </div>
          <div class="kp-field">
            <div class="bt-row bt-row--between">
              <label class="kp-label" for="bt-bag-varietal">Bean Variety</label>
              <div data-varietal-dropdown-slot="1"></div>
            </div>
            <p class="bt-field-explain">The coffee plant variety (like Gesha, Bourbon, or Caturra, similar to Honeycrisp vs. Gala apples). Optional.</p>
            <input id="bt-bag-varietal" class="kp-input" type="text" placeholder="e.g. Gesha, Bourbon, SL28" />
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Price Paid ($) &amp; Size (g / oz)</span>
          <p class="bt-field-explain">Optional: tracks your total coffee spend and calculates true cost per cup (even when family members brew unlogged cups at home).</p>
          <div class="bt-form-grid">
            <div class="kp-field">
              <label class="kp-sr-only" for="bt-bag-price">Price Paid in dollars</label>
              <input id="bt-bag-price" class="kp-input kp-tnum" type="number" min="0" max="2000" step="0.01" placeholder="Price paid ($), e.g. 22.00" />
            </div>
            <div class="kp-field">
              <label class="kp-sr-only" for="bt-bag-weight">Bag weight in grams</label>
              <input id="bt-bag-weight" class="kp-input kp-tnum" type="number" min="1" max="10000" placeholder="Size (g), e.g. 340" />
            </div>
          </div>
          <div class="kp-rocker kp-rocker--wrap" style="margin-top:6px;" role="group" aria-label="Bag weight presets">
            ${BAG_WEIGHT_PRESET_OPTIONS.map(
              (p) =>
                `<button type="button" class="kp-rocker__key bt-tnum" data-weight-preset="${p.grams}" aria-pressed="false" title="${escapeHtml(p.secondaryLabel)}">${escapeHtml(p.label)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field kp-hidden">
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

      <div id="bt-entry-recipe-payoff" class="bt-entry-recipe-payoff bt-tnum" data-entry-recipe-payoff="1" aria-live="polite"></div>

      <p class="kp-ticket kp-ticket--berry kp-hidden" data-entry-error="1" role="alert"></p>

      <div class="bt-entry-express-bar" data-entry-express-bar="1">
        <div class="bt-entry-express-bar__actions">
          <button type="button" id="bt-entry-quick-brew" class="bt-btn bt-btn--terracotta" data-entry-quick-brew="1">
            ${renderUiIcon('brewer', { size: 17 })}
            <span data-entry-next-cta-label="1">Next: Pick Brewer &amp; Brew This Cup &rarr;</span>
          </button>
          <button type="button" id="bt-entry-quick-save" class="bt-btn bt-btn--clay" data-entry-quick-save="1">
            ${renderUiIcon('play', { size: 16 })}
            <span data-entry-brew-now-cta="1">1-Tap Brew Now</span>
          </button>
        </div>
        <button type="button" id="bt-entry-optimize-xbloom" class="bt-btn bt-btn--compact bt-btn--mist bt-entry-xbloom-cardless-cta" data-entry-optimize-xbloom="1">
          ${renderUiIcon('brewerXbloom', { size: 16 })}
          <span>Optimize Custom Beans for xBloom (No Card Needed) &rarr;</span>
        </button>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--text kp-hidden" data-entry-clear-blank="1" data-entry-clear-all="1">
          <span>&#8634; Clear &amp; Start New Blank Coffee</span>
        </button>
      </div>

      <div class="bt-row kp-hidden" data-entry-submit-row="1">
        <button type="submit" class="bt-btn bt-btn--terracotta kp-btn--lg" data-entry-primary-btn="1">
          ${renderUiIcon('brewer', { size: 20 })}
          <span data-entry-primary-label="1">Save Changes &amp; Pick Brewer</span>
        </button>
        <button type="button" class="bt-btn kp-btn--lg" data-save-only="1">
          ${renderUiIcon('check', { size: 18 })}
          <span>Save Changes Only</span>
        </button>
        <button type="button" id="bt-entry-save-rebought" class="bt-btn bt-btn--clay kp-btn--lg kp-hidden" data-save-rebought="1">
          ${renderUiIcon('addBag', { size: 18 })}
          <span>Save as Fresh Re-Bought Bag</span>
        </button>
        <button type="button" id="bt-entry-delete-bag" class="bt-btn bt-btn--mist bt-btn--compact kp-hidden" data-entry-delete-bag="1">
          ${renderUiIcon('trash', { size: 16 })}
          <span data-entry-delete-label="1">Delete Coffee</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text kp-hidden" data-cancel-edit="1">Cancel Edit</button>
      </div>
    </form>
  `;

  const headingEl = root.querySelector('[data-entry-heading]') as HTMLElement;
  const subEl = root.querySelector('[data-entry-sub]') as HTMLElement;
  const modeTrackEl = root.querySelector('[data-entry-mode-track]') as HTMLElement;
  const savedWrapEl = root.querySelector('[data-entry-saved-wrap]') as HTMLElement;
  const savedPickerSlot = root.querySelector('[data-entry-saved-picker-slot]') as HTMLElement;
  const photoInputEl = root.querySelector('#bt-entry-photo-input') as HTMLInputElement;
  const photoCardEl = root.querySelector('[data-entry-photo-card]') as HTMLElement;
  const nfcBannerEl = root.querySelector('#bt-entry-nfc-uid-banner') as HTMLElement;
  let dismissedNfcUid: string | null = null;
  let lastNfcBannerSig = '';
  const expressBarEl = root.querySelector('[data-entry-express-bar]') as HTMLElement;
  const submitRowEl = root.querySelector('[data-entry-submit-row]') as HTMLElement;
  const editSavedToggleBtn = root.querySelector('[data-entry-edit-saved-toggle]') as HTMLButtonElement;
  const brewNowCtaEl = root.querySelector('[data-entry-brew-now-cta]') as HTMLElement;
  let editSavedDrawerOpen = false;
  let beanSaveMode: 'quick1' | 'save' = 'save';
  let halfCafSelected = false;
  const roastLearnPanelEl = root.querySelector('[data-entry-learn-panel="roast"]') as HTMLElement;
  const processLearnPanelEl = root.querySelector('[data-entry-learn-panel="process"]') as HTMLElement;

  const aiPaneEl = root.querySelector('[data-entry-ai-pane]') as HTMLElement;
  const entryBeanjaminEl = root.querySelector('[data-entry-beanjamin]') as HTMLImageElement;
  const aiPromptWrap = root.querySelector('[data-ai-prompt-wrap]') as HTMLElement;
  const aiPromptToggleBtn = root.querySelector('[data-ai-preview-toggle]') as HTMLButtonElement;
  const aiPromptBox = root.querySelector('#bt-ai-prompt-box') as HTMLTextAreaElement;
  const aiCopyStatus = root.querySelector('[data-ai-copy-status]') as HTMLElement;
  const aiPasteEl = root.querySelector('#bt-ai-paste') as HTMLTextAreaElement;
  const aiParseBtn = root.querySelector('[data-ai-parse]') as HTMLButtonElement;
  const aiFeedbackEl = root.querySelector('[data-ai-parse-feedback]') as HTMLElement;
  const dossierCountEl = root.querySelector('[data-dossier-count]') as HTMLElement;
  const dossierSlotsEl = root.querySelector('[data-dossier-slots]') as HTMLElement;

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
  const roasterDropdownSlot = root.querySelector('[data-roaster-dropdown-slot]') as HTMLElement;
  const originDropdownSlot = root.querySelector('[data-origin-dropdown-slot]') as HTMLElement;
  const regionDropdownSlot = root.querySelector('[data-region-dropdown-slot]') as HTMLElement;
  const notesDropdownSlot = root.querySelector('[data-notes-dropdown-slot]') as HTMLElement;
  const varietalDropdownSlot = root.querySelector('[data-varietal-dropdown-slot]') as HTMLElement;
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
  const bagFaceFrontEl = root.querySelector('[data-bag-face-front]') as HTMLElement;
  const bagFaceBackEl = root.querySelector('[data-bag-face-back]') as HTMLElement;
  const bagBackElevEl = root.querySelector('[data-bag-back-elev]') as HTMLElement;
  const bagBackSpecsEl = root.querySelector('[data-bag-back-specs]') as HTMLElement;
  const bagFlipLabelEl = root.querySelector('[data-bag-flip-label]') as HTMLElement;
  const drawerEl = root.querySelector('[data-lab-drawer]') as HTMLElement;
  const primaryLabelEl = root.querySelector('[data-entry-primary-label]') as HTMLElement;
  const saveOnlyBtn = root.querySelector('[data-save-only]') as HTMLButtonElement;
  const saveReboughtBtn = root.querySelector('[data-save-rebought]') as HTMLButtonElement;
  const deleteBagBtn = root.querySelector('#bt-entry-delete-bag') as HTMLButtonElement;
  const deleteBagLabelEl = root.querySelector('[data-entry-delete-label]') as HTMLElement;
  const cancelEditBtn = root.querySelector('[data-cancel-edit]') as HTMLButtonElement;
  const undoBannerEl = root.querySelector('[data-entry-undo-banner]') as HTMLElement;

  const bagPreviewEl = root.querySelector('[data-bag-preview]') as HTMLElement;
  const previewMoodEl = root.querySelector('[data-preview-mood]') as HTMLElement;
  const recipePayoffEl = root.querySelector('[data-entry-recipe-payoff]') as HTMLElement;
  const clearNameXBtn = root.querySelector('[data-clear-input="bt-bag-name"]') as HTMLButtonElement;
  const clearRoasterXBtn = root.querySelector('[data-clear-input="bt-bag-roaster"]') as HTMLButtonElement;
  const clearBlankBagBtn = root.querySelector('[data-entry-clear-blank]') as HTMLButtonElement;
  const previewSpecBadgeEl = root.querySelector('[data-preview-spec-badge]') as HTMLElement;
  const previewMetaEl = root.querySelector('[data-preview-meta]') as HTMLElement;
  const previewNotesEl = root.querySelector('[data-preview-notes]') as HTMLElement;
  const procMoreBtn = root.querySelector('[data-proc-more]') as HTMLButtonElement;

  const buildRoasterGroups = (): TactileSelectGroup[] => {
    const groups: TactileSelectGroup[] = [];
    if (savedRoasters.length > 0) {
      groups.push({
        heading: 'Your Saved Roasters',
        options: savedRoasters.map((r) => ({ value: r })),
      });
    }
    groups.push({
      heading: 'Specialty Roasters',
      options: SPECIALTY_ROASTERS.map((r) => ({ value: r })),
    });
    return groups;
  };

  const buildOriginGroups = (): TactileSelectGroup[] => {
    const groups: TactileSelectGroup[] = [];
    if (savedOrigins.length > 0) {
      groups.push({
        heading: 'Your Saved Origins',
        options: savedOrigins.map((o) => ({ value: o })),
      });
    }
    groups.push({
      heading: 'Specialty Coffee Countries',
      options: COFFEE_ORIGIN_CATALOG.map((entry) => ({
        value: entry.country,
        hint: `${entry.regions.length} regions · ${entry.macroRegion}`,
      })),
    });
    return groups;
  };

  const buildRegionGroups = (countryRaw: string): TactileSelectGroup[] => {
    const groups: TactileSelectGroup[] = [];
    const canonical = findOriginCatalogEntry(countryRaw)?.country ?? null;
    const countryRegions = canonical ? getRegionsForOrigin(canonical) : [];
    if (canonical && countryRegions.length > 0) {
      groups.push({
        heading: `Regions in ${canonical}`,
        options: countryRegions.map((r) => ({ value: r, hint: canonical })),
      });
    }
    if (savedRegions.length > 0) {
      groups.push({
        heading: 'Your Saved Regions',
        options: savedRegions.map((r) => ({ value: r })),
      });
    }
    groups.push({
      heading: canonical ? 'All Other Coffee Regions' : 'All Specialty Coffee Regions',
      options: ALL_SPECIALTY_REGIONS.filter((item) => item.country !== canonical).map((item) => ({
        value: item.region,
        hint: item.country,
      })),
    });
    return groups;
  };

  const buildVarietalGroups = (): TactileSelectGroup[] => {
    const groups: TactileSelectGroup[] = [];
    if (savedVarietals.length > 0) {
      groups.push({
        heading: 'Your Saved Varietals',
        options: savedVarietals.map((v) => ({ value: v })),
      });
    }
    groups.push({
      heading: 'Specialty Cultivars',
      options: SPECIALTY_VARIETAL_CATALOG.map((v) => ({
        value: v.label,
        hint: v.aliases.length > 0 ? v.aliases.slice(0, 2).join(', ') : undefined,
      })),
    });
    return groups;
  };

  const buildNotesGroups = (): TactileSelectGroup[] => {
    const groups: TactileSelectGroup[] = [];
    if (savedNotes.length > 0) {
      groups.push({
        heading: 'Your Saved Tasting Notes',
        options: savedNotes.map((n) => ({ value: n })),
      });
    }
    for (const grp of BAG_TASTING_NOTE_GROUPS) {
      groups.push({
        heading: grp.label,
        options: grp.notes.map((n) => ({ value: n })),
      });
    }
    return groups;
  };

  const roasterDropdown = createTactileSelectDropdown({
    id: 'bt-bag-roaster-pick',
    label: 'Pick Roaster',
    placeholder: 'Pick',
    searchPlaceholder: 'Search roasters or type custom...',
    compactTrigger: true,
    triggerLabelOverride: 'Pick',
    groups: buildRoasterGroups(),
    onChange: (vals) => {
      roasterEl.value = vals[0] ?? '';
      updateBagPreview();
    },
  });

  const regionDropdown = createTactileSelectDropdown({
    id: 'bt-bag-region',
    label: 'Coffee Region',
    placeholder: 'Select region (e.g. Huila)',
    searchPlaceholder: 'Search regions or type custom...',
    groups: buildRegionGroups(''),
    onChange: (vals) => {
      selectedRegion = vals[0] ?? '';
      if (selectedRegion && !selectedOrigin) {
        const inferred = inferCountryFromRegion(selectedRegion);
        if (inferred) {
          selectedOrigin = inferred;
          originDropdown.setSelected([inferred]);
          regionDropdown.setGroups(buildRegionGroups(inferred));
        }
      }
      updateBagPreview();
    },
  });

  const originDropdown = createTactileSelectDropdown({
    id: 'bt-bag-origin',
    label: 'Origin / Country',
    placeholder: 'Select country (e.g. Ethiopia)',
    searchPlaceholder: 'Search countries or type custom...',
    groups: buildOriginGroups(),
    onChange: (vals) => {
      selectedOrigin = vals[0] ?? '';
      regionDropdown.setGroups(buildRegionGroups(selectedOrigin));
      updateBagPreview();
    },
  });

  const notesDropdown = createTactileSelectDropdown({
    id: 'bt-bag-notes-pick',
    label: 'Tasting Notes',
    placeholder: 'Pick notes',
    searchPlaceholder: 'Search notes or add custom...',
    multi: true,
    compactTrigger: true,
    triggerLabelOverride: 'Pick notes',
    groups: buildNotesGroups(),
    onChange: (vals) => {
      notesEl.value = vals.join(', ');
      updateBagPreview();
    },
  });

  const varietalDropdown = createTactileSelectDropdown({
    id: 'bt-bag-varietal-pick',
    label: 'Varietal / Cultivar',
    placeholder: 'Pick varietals',
    searchPlaceholder: 'Search cultivars or type custom...',
    multi: true,
    compactTrigger: true,
    triggerLabelOverride: 'Pick varietals',
    groups: buildVarietalGroups(),
    onChange: (vals) => {
      varietalEl.value = vals.join(', ');
      updateBagPreview();
    },
  });

  const buildSavedCoffeeGroups = (coffees: readonly CoffeeBag[]): TactileSelectGroup[] => {
    const active = coffees.filter((c) => !c.finished);
    const finished = coffees.filter((c) => c.finished);
    const toOpt = (c: CoffeeBag) => ({
      value: c.id,
      label: c.name || 'Untitled coffee',
      hint: formatCoffeeSubtitleMeta(c) || 'Saved coffee bag',
    });
    const groups: TactileSelectGroup[] = [];
    if (active.length > 0) {
      groups.push({ heading: 'Active Saved Coffees', options: active.map(toOpt) });
    }
    if (finished.length > 0) {
      groups.push({ heading: 'Finished / Archived Bags', options: finished.map(toOpt) });
    }
    return groups;
  };

  const savedCoffeePicker = createTactileSelectDropdown({
    id: 'bt-entry-saved-picker',
    label: 'Pick a Saved Coffee to Edit or Re-Bag',
    placeholder: 'Saved',
    searchPlaceholder: 'Search coffee, roaster, origin...',
    compactTrigger: true,
    triggerLabelOverride: 'Saved',
    allowCustom: false,
    groups: [],
    onChange: (vals) => {
      const pickedId = vals[0] ?? '';
      if (!pickedId) {
        resetForm(false, true);
        return;
      }
      const match = latestEntryVm?.coffees.find(
        (c) => c.id === pickedId || c.coffeeId === pickedId,
      );
      if (match) {
        startEditing(match, true);
      }
    },
  });

  savedPickerSlot.appendChild(savedCoffeePicker.element);
  roasterDropdownSlot.appendChild(roasterDropdown.element);
  originDropdownSlot.appendChild(originDropdown.element);
  regionDropdownSlot.appendChild(regionDropdown.element);
  notesDropdownSlot.appendChild(notesDropdown.element);
  varietalDropdownSlot.appendChild(varietalDropdown.element);

  const syncPresetButtons = (): void => {
    const curW = weightEl.value.trim() ? Math.round(Number(weightEl.value)) : NaN;
    const isKnownWeightPreset = Number.isFinite(curW) && BAG_WEIGHT_PRESET_SET.has(curW);
    root.querySelectorAll<HTMLElement>('[data-weight-preset]').forEach((btn) => {
      const targetW = Number(btn.dataset.weightPreset);
      btn.setAttribute('aria-pressed', isKnownWeightPreset && curW === targetW ? 'true' : 'false');
    });
    const curE = elevMEl.value.trim() ? Math.round(Number(elevMEl.value)) : NaN;
    root.querySelectorAll<HTMLElement>('[data-elev-preset]').forEach((btn) => {
      const rawM = btn.dataset.elevPreset ?? '';
      const cls = btn.dataset.elevPresetClass ?? '';
      const active = rawM
        ? Number.isFinite(curE) && curE === Number(rawM)
        : !Number.isFinite(curE) && selectedElevClass === cls;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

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
    const isBlankNewBag =
      !editingBag &&
      !nameEl.value.trim() &&
      !roasterEl.value.trim() &&
      !selectedOrigin.trim() &&
      !notesEl.value.trim();
    clearNameXBtn.classList.toggle('kp-hidden', !nameEl.value.trim());
    clearRoasterXBtn.classList.toggle('kp-hidden', !roasterEl.value.trim());
    clearBlankBagBtn.classList.toggle('kp-hidden', isBlankNewBag);

    if (isBlankNewBag) {
      bagPreviewEl.dataset.paletteId = 'neutral_new';
      bagPreviewEl.style.setProperty('--bag-surface', '#fbf6ec');
      bagPreviewEl.style.setProperty('--bag-spine', '#c84620');
      bagPreviewEl.style.setProperty('--bag-ink', '#211610');
      bagPreviewEl.style.setProperty('--bag-foil', '#efe7d8');
      previewMoodEl.textContent = 'NEW COFFEE BAG';
    } else {
      const liveDraftPalette = classifyBagFlavorPalette({
        name: nameEl.value.trim(),
        roaster: roasterEl.value.trim(),
        origin: selectedOrigin.trim() || 'unknown',
        process: selectedProcess,
        roastLevel: selectedRoast,
        varietal: varietalEl.value.trim() || undefined,
        bagNotes: normalizeBagNotes(undefined, notesEl.value, 6),
        bagNotesRaw: notesEl.value.trim() || undefined,
      });
      bagPreviewEl.dataset.paletteId = liveDraftPalette.familyId;
      bagPreviewEl.style.setProperty('--bag-surface', liveDraftPalette.cardSurfaceHex);
      bagPreviewEl.style.setProperty('--bag-spine', liveDraftPalette.spineAccentHex);
      bagPreviewEl.style.setProperty('--bag-ink', liveDraftPalette.inkHex);
      bagPreviewEl.style.setProperty('--bag-foil', liveDraftPalette.foilBadgeHex);
      previewMoodEl.textContent = liveDraftPalette.label;
    }

    const elevVal = elevMEl.value.trim() ? Number(elevMEl.value) : undefined;
    const isDecafSelected = selectedDecaf !== 'none';
    const roastPayoffLabel =
      selectedRoast === 'unknown' ? 'Balanced' : formatRoastLabel(selectedRoast);
    const procPayoffLabel =
      selectedProcess === 'unknown' ? '' : formatProcessLabel(selectedProcess);
    let estTempF =
      selectedRoast === 'light'
        ? 205
        : selectedRoast === 'medium_light'
          ? 203
          : selectedRoast === 'medium'
            ? 199
            : selectedRoast === 'medium_dark'
              ? 195
              : selectedRoast === 'dark'
                ? 192
                : 201;
    if (
      selectedProcess === 'natural' ||
      selectedProcess === 'anaerobic' ||
      selectedProcess === 'co_ferment' ||
      selectedProcess === 'thermal_shock'
    ) {
      estTempF -= 3;
    }
    if (isDecafSelected) estTempF = Math.min(estTempF - 5, 194);
    const rawRoastDate = roastDateEl.value.trim().slice(0, 10);
    let restTag = '';
    let bloomS = 40;
    if (rawRoastDate) {
      const parsedMs = Date.parse(`${rawRoastDate}T00:00:00Z`);
      if (Number.isFinite(parsedMs)) {
        const ageD = Math.max(0, Math.floor((Date.now() - parsedMs) / 86_400_000));
        if (ageD < 6) {
          restTag = `Day ${ageD} Fresh`;
          bloomS = 50;
        } else if (ageD <= 28) {
          restTag = `Day ${ageD} Peak`;
          bloomS = 42;
        } else {
          restTag = `Day ${ageD} Mature`;
          bloomS = 32;
        }
      }
    }
    const elevTag =
      typeof elevVal === 'number' && Number.isFinite(elevVal) && elevVal > 0
        ? `${Math.round(elevVal).toLocaleString()}m`
        : selectedElevClass === 'very_high'
          ? '2,000m+'
          : selectedElevClass === 'high'
            ? '1,800m'
            : '';
    const tempStr =
      latestEntryVm?.tempUnit === 'C'
        ? `${Math.round(((estTempF - 32) * 5) / 9)}°C`
        : `${estTempF}°F`;
    if (isDecafSelected) {
      recipePayoffEl.innerHTML = `<strong>Recipe Payoff:</strong> Decaf selected &rarr; gentler ${tempStr} water &amp; low-swirl pour prevents fines stalling`;
    } else {
      const traits = [`${roastPayoffLabel}${procPayoffLabel ? ` ${procPayoffLabel}` : ''}`, elevTag, restTag]
        .filter(Boolean)
        .join(' · ');
      const finishGoal =
        selectedProcess === 'natural' || selectedProcess === 'honey'
          ? 'jammy sweetness without bitterness'
          : selectedRoast === 'dark' || selectedRoast === 'medium_dark'
            ? 'smooth chocolate body with zero ash'
            : 'crisp sweet-fruit clarity';
      recipePayoffEl.innerHTML = `<strong>Recipe Payoff:</strong> ${escapeHtml(traits)} &rarr; ${tempStr} water, ${bloomS}s CO2 bloom &amp; ${finishGoal}`;
    }
    const origin = selectedOrigin.trim();
    const region = selectedRegion.trim();
    const originRegionLine = [origin, region].filter(Boolean).join(' · ');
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

    previewMetaEl.textContent = [originRegionLine || 'Origin & region optional', procLabel]
      .filter(Boolean)
      .join(' · ');

    const parsedNotes = normalizeBagNotes(undefined, notesEl.value, 5);
    previewNotesEl.innerHTML =
      parsedNotes.length > 0
        ? escapeHtml(parsedNotes.join(' · '))
        : '<span class="kp-hint" style="font-size:0.8125rem;">Add tasting notes below to stamp them on this bag</span>';

    // Update physical Back-of-Bag 3D Roaster Spec Sheet & Elevation Barometer
    bagBackElevEl.innerHTML = renderElevationMeterSvg(
      typeof elevVal === 'number' && Number.isFinite(elevVal) ? elevVal : undefined,
      selectedElevClass,
    );
    const speciesLabel = SPECIES_OPTIONS.find((s) => s.id === selectedSpecies)?.label ?? 'Arabica';
    const decafLabel = DECAF_OPTIONS.find((d) => d.id === selectedDecaf)?.label ?? 'Regular';
    const packStr =
      [
        weightRaw && Number.isFinite(Number(weightRaw)) && Number(weightRaw) > 0
          ? `${Math.round(Number(weightRaw))}g`
          : '',
        priceRaw && Number.isFinite(Number(priceRaw)) && Number(priceRaw) >= 0
          ? `$${Number(priceRaw).toFixed(2).replace(/\.00$/, '')}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Unset';
    const lotFlags = [isBlend ? 'Blend' : 'Single Origin', isFrozen ? 'Frozen' : 'Counter'].join(' · ');
    bagBackSpecsEl.innerHTML = `
      <div class="bt-bag-back-spec"><span class="bt-bag-back-spec__k">VARIETAL</span><strong>${escapeHtml(varietalEl.value.trim() || 'Heirloom / Unset')}</strong></div>
      <div class="bt-bag-back-spec"><span class="bt-bag-back-spec__k">SPECIES · DECAF</span><strong>${escapeHtml(`${speciesLabel} · ${decafLabel}`)}</strong></div>
      <div class="bt-bag-back-spec"><span class="bt-bag-back-spec__k">BAG · LOT</span><strong>${escapeHtml(`${packStr} · ${lotFlags}`)}</strong></div>
    `;

    // Update live 8-slot AI Roaster Field Dossier Tag
    const elevText =
      typeof elevVal === 'number' && Number.isFinite(elevVal) && elevVal > 0
        ? `${Math.round(elevVal)} m`
        : selectedElevClass !== 'unknown'
          ? selectedElevClass.replace('_', ' ')
          : '';
    const dossierSlots: Array<{ label: string; value: string; filled: boolean }> = [
      { label: 'Roaster', value: roasterEl.value.trim(), filled: Boolean(roasterEl.value.trim()) },
      { label: 'Origin · Region', value: originRegionLine, filled: Boolean(originRegionLine) },
      {
        label: 'Process',
        value: selectedProcess !== 'unknown' ? formatProcessLabel(selectedProcess) : '',
        filled: Boolean(lastParseResult?.bag.process && lastParseResult.bag.process !== 'unknown') || Boolean(nameEl.value.trim() && selectedProcess !== 'unknown'),
      },
      {
        label: 'Roast',
        value: selectedRoast !== 'unknown' ? formatRoastLabel(selectedRoast) : '',
        filled: Boolean(lastParseResult?.bag.roastLevel && lastParseResult.bag.roastLevel !== 'unknown') || Boolean(nameEl.value.trim() && selectedRoast !== 'unknown'),
      },
      { label: 'Varietal', value: varietalEl.value.trim(), filled: Boolean(varietalEl.value.trim()) },
      { label: 'Elevation', value: elevText, filled: Boolean(elevText) },
      { label: 'Roast Date', value: roastDateEl.value.trim(), filled: Boolean(roastDateEl.value.trim()) },
      {
        label: 'Notes',
        value: parsedNotes.slice(0, 2).join(', '),
        filled: parsedNotes.length > 0,
      },
    ];
    const stampedCount = dossierSlots.filter((s) => s.filled).length;
    dossierCountEl.textContent =
      stampedCount > 0 ? `${stampedCount} / 8 STAMPED` : '0 / 8 SLOTS';
    dossierCountEl.classList.toggle('is-stamped', stampedCount > 0);
    dossierSlotsEl.innerHTML = dossierSlots
      .map(
        (slot) => `
          <div class="bt-dossier-slot ${slot.filled ? 'is-filled' : ''}">
            <span class="bt-dossier-slot__k">${escapeHtml(slot.label)}</span>
            <span class="bt-dossier-slot__v">${escapeHtml(slot.filled && slot.value ? slot.value : 'Pending')}</span>
          </div>
        `,
      )
      .join('');
  };

  const syncTabUi = (forceShowForm = false): void => {
    const isEditing = editingBag !== null;
    headingEl.textContent = isEditing ? 'Edit Saved Coffee' : 'Enter Coffee Beans';
    subEl.textContent = isEditing
      ? `Updating ${editingBag?.roaster ? `${editingBag.roaster} · ` : ''}${editingBag?.name ?? ''}`
      : '';
    subEl.classList.toggle('kp-hidden', !isEditing);
    modeTrackEl.classList.toggle('kp-hidden', isEditing);
    primaryLabelEl.textContent = isEditing
      ? 'Save Changes'
      : beanSaveMode === 'quick1'
        ? 'Next: Pick Brewer & Brew This Cup'
        : 'Save & Pick Brewer';
    saveOnlyBtn.classList.toggle('kp-hidden', isEditing);
    saveReboughtBtn.classList.toggle('kp-hidden', !isEditing);
    deleteBagBtn.classList.toggle('kp-hidden', !isEditing || !actions.onDeleteCoffee);
    deleteBagBtn.classList.toggle('bt-btn--danger-confirm', confirmDeleteEditing);
    deleteBagBtn.classList.toggle('bt-btn--mist', !confirmDeleteEditing);
    deleteBagLabelEl.textContent = confirmDeleteEditing ? 'Confirm Delete?' : 'Delete Coffee';
    cancelEditBtn.classList.toggle('kp-hidden', !isEditing);
    expressBarEl.classList.toggle('kp-hidden', isEditing);
    submitRowEl.classList.toggle('kp-hidden', !isEditing);

    // BT-148: Detach browser <datalist> while editing a saved coffee so spelling fixes
    // never hijack the current bag's name into another coffee on the shelf!
    if (isEditing) {
      nameEl.removeAttribute('list');
    } else {
      nameEl.setAttribute('list', 'bt-known-coffees');
    }

    root.querySelectorAll<HTMLElement>('[data-entry-tab]').forEach((b) => {
      const sel = b.dataset.entryTab === entryTab;
      b.setAttribute('aria-pressed', sel ? 'true' : 'false');
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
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
    const isDecafActive = selectedDecaf !== 'none';
    root.querySelectorAll<HTMLElement>('[data-entry-caff-quick]').forEach((btn) => {
      const key = btn.dataset.entryCaffQuick;
      const pressed =
        key === 'half_caf'
          ? halfCafSelected
          : key === 'decaf'
            ? isDecafActive && !halfCafSelected
            : !isDecafActive && !halfCafSelected;
      btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    });
    const activeNotes = new Set(
      normalizeBagNotes(undefined, notesEl.value, 10).map((n) => n.toLowerCase()),
    );
    root.querySelectorAll<HTMLElement>('[data-entry-quick-note]').forEach((btn) => {
      const n = (btn.dataset.entryQuickNote ?? '').toLowerCase();
      btn.setAttribute('aria-pressed', activeNotes.has(n) ? 'true' : 'false');
    });
    blendSwitchEl.setAttribute('aria-checked', isBlend ? 'true' : 'false');
    frozenSwitchEl.setAttribute('aria-checked', isFrozen ? 'true' : 'false');
  };

  const setLabDrawer = (open: boolean): void => {
    labDrawerOpen = open;
    root.querySelectorAll<HTMLElement>('[data-lab-drawer-btn]').forEach((btn) => {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    bagPreviewEl.dataset.bagFlipped = open ? 'true' : 'false';
    bagPreviewEl.classList.toggle('is-flipped', open);
    bagFlipLabelEl.textContent = open ? 'Front Preview ↺' : 'Spec Preview ↻';
    bagFaceFrontEl.setAttribute('aria-hidden', open ? 'true' : 'false');
    bagFaceBackEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    (bagFaceFrontEl as HTMLElement & { inert?: boolean }).inert = open;
    (bagFaceBackEl as HTMLElement & { inert?: boolean }).inert = !open;
    // BT-189: NEVER hide editable bean fields behind Flip Bag — keep ALL fields visible top-to-bottom!
    frontFieldsEl.classList.remove('kp-hidden');
    drawerEl.classList.remove('kp-hidden');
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
    if (bag.roaster !== undefined) {
      roasterEl.value = bag.roaster;
      roasterDropdown.setSelected(bag.roaster ? [bag.roaster] : []);
    }
    if (bag.origin !== undefined) {
      const cleanOrig = bag.origin === 'unknown' ? '' : bag.origin.trim();
      const split = !bag.region ? splitCombinedOriginAndRegion(cleanOrig) : null;
      if (split) {
        selectedOrigin = split.country;
        selectedRegion = split.region;
        originDropdown.setSelected([split.country]);
        regionDropdown.setGroups(buildRegionGroups(split.country));
        regionDropdown.setSelected([split.region]);
      } else {
        const canonical = findOriginCatalogEntry(cleanOrig)?.country ?? null;
        selectedOrigin = canonical ?? cleanOrig;
        originDropdown.setSelected(selectedOrigin ? [selectedOrigin] : []);
        regionDropdown.setGroups(buildRegionGroups(selectedOrigin));
      }
    }
    if (bag.region !== undefined) {
      selectedRegion = bag.region.trim();
      regionDropdown.setSelected(selectedRegion ? [selectedRegion] : []);
      if (selectedRegion && !selectedOrigin) {
        const inferred = inferCountryFromRegion(selectedRegion);
        if (inferred) {
          selectedOrigin = inferred;
          originDropdown.setSelected([inferred]);
          regionDropdown.setGroups(buildRegionGroups(inferred));
        }
      }
    }
    if (bag.roastDate !== undefined) roastDateEl.value = bag.roastDate ? bag.roastDate.slice(0, 10) : '';
    if (bag.bagNotesRaw || (bag.bagNotes && bag.bagNotes.length > 0)) {
      const normNotes = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 10);
      notesEl.value = normNotes.join(', ');
      notesDropdown.setSelected(normNotes);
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
    const rawExt = bag as Partial<CoffeeBag> & {
      elevationFt?: number;
      decafMethod?: DecafProcess;
      pricePaid?: number;
      cryo?: boolean;
      storedFrozen?: boolean;
    };
    const resolvedElevM =
      typeof bag.elevationM === 'number' && Number.isFinite(bag.elevationM) && bag.elevationM > 0
        ? bag.elevationM
        : typeof rawExt.elevationFt === 'number' &&
            Number.isFinite(rawExt.elevationFt) &&
            rawExt.elevationFt > 0
          ? Math.round(rawExt.elevationFt * 0.3048)
          : undefined;
    if (resolvedElevM !== undefined) {
      elevMEl.value = String(Math.round(resolvedElevM));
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
      varietalDropdown.setSelected(
        bag.varietal
          .split(/[,;/]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      );
      touchedLab = true;
    }
    if (bag.species) selectedSpecies = bag.species;
    const resolvedDecafProc = bag.decafProcess ?? rawExt.decafMethod;
    if (bag.decaf || (resolvedDecafProc && resolvedDecafProc !== 'none')) {
      selectedDecaf = resolvedDecafProc && resolvedDecafProc !== 'none' ? resolvedDecafProc : 'unknown';
      touchedLab = true;
    } else if (bag.decaf === false) {
      selectedDecaf = 'none';
    }
    if (typeof bag.blend === 'boolean') isBlend = bag.blend;
    if (typeof bag.isFrozen === 'boolean') {
      isFrozen = bag.isFrozen;
    } else if (typeof rawExt.cryo === 'boolean') {
      isFrozen = rawExt.cryo;
    } else if (typeof rawExt.storedFrozen === 'boolean') {
      isFrozen = rawExt.storedFrozen;
    }
    if (typeof bag.bagWeightG === 'number' && Number.isFinite(bag.bagWeightG)) {
      weightEl.value = String(bag.bagWeightG);
      touchedLab = true;
    }
    const resolvedPrice =
      typeof bag.price === 'number' && Number.isFinite(bag.price)
        ? bag.price
        : typeof rawExt.pricePaid === 'number' && Number.isFinite(rawExt.pricePaid)
          ? rawExt.pricePaid
          : undefined;
    if (resolvedPrice !== undefined) {
      priceEl.value = String(resolvedPrice);
      touchedLab = true;
    }
    syncExtraControlsUi();
    syncPresetButtons();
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
    const blank = createBlankCoffeeBagDraft();
    form.reset();
    clearInvalidHighlights();
    errorEl.classList.add('kp-hidden');
    selectedOrigin = blank.origin ?? '';
    selectedRegion = blank.region ?? '';
    roasterDropdown.close();
    originDropdown.close();
    regionDropdown.close();
    notesDropdown.close();
    varietalDropdown.close();
    roasterDropdown.setSelected([]);
    originDropdown.setSelected([]);
    regionDropdown.setGroups(buildRegionGroups(''));
    regionDropdown.setSelected([]);
    notesDropdown.setSelected([]);
    varietalDropdown.setSelected([]);
    selectedRoast = 'medium_light';
    selectedProcess = 'washed';
    setMoreProcessOpen(false);
    selectedElevClass = blank.elevationClass ?? 'unknown';
    selectedSpecies = blank.species ?? 'arabica';
    selectedDecaf = blank.decafProcess ?? 'none';
    halfCafSelected = false;
    isBlend = Boolean(blank.blend);
    isFrozen = Boolean(blank.isFrozen);
    syncRoastUi();
    syncProcessUi();
    syncExtraControlsUi();
    syncPresetButtons();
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

  const buildBagFromForm = (asFreshRebought = false): CoffeeBag | null => {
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
    const base = asFreshRebought ? null : editingBag;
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
      origin: selectedOrigin.trim() || 'unknown',
      region: selectedRegion.trim() || undefined,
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
      remainingG: asFreshRebought
        ? Number.isFinite(weightNum)
          ? weightNum
          : undefined
        : base?.remainingG,
      finished: asFreshRebought ? false : base?.finished,
      price: Number.isFinite(priceNum) ? priceNum : undefined,
      currency: base?.currency ?? editingBag?.currency ?? 'USD',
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
    if (b.region && b.region.trim()) {
      patch.region = b.region.trim();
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

  const hideUndoBanner = (): void => {
    undoSnapshot = null;
    undoBannerEl.classList.add('kp-hidden');
  };

  const captureUndoSnapshot = (): EntryUndoSnapshot | null => {
    const hasDirtyContent = Boolean(
      editingBag ||
        lastParseResult ||
        aiPasteEl.value.trim() ||
        nameEl.value.trim() ||
        roasterEl.value.trim() ||
        selectedOrigin.trim() ||
        selectedRegion.trim() ||
        notesEl.value.trim() ||
        varietalEl.value.trim() ||
        elevMEl.value.trim() ||
        weightEl.value.trim() ||
        priceEl.value.trim() ||
        roastDateEl.value.trim(),
    );
    if (!hasDirtyContent) return null;
    return {
      entryTab,
      editingBag,
      lastParseResult,
      labDrawerOpen,
      aiPaste: aiPasteEl.value,
      name: nameEl.value,
      roaster: roasterEl.value,
      origin: selectedOrigin,
      region: selectedRegion,
      roastLevel: selectedRoast,
      process: selectedProcess,
      roastDate: roastDateEl.value,
      notes: notesEl.value,
      varietal: varietalEl.value,
      elevM: elevMEl.value,
      elevClass: selectedElevClass,
      weight: weightEl.value,
      price: priceEl.value,
      species: selectedSpecies,
      decaf: selectedDecaf,
      isBlend,
      isFrozen,
    };
  };

  const restoreUndoSnapshot = (): void => {
    if (!undoSnapshot) return;
    const snap = undoSnapshot;
    undoSnapshot = null;
    undoBannerEl.classList.add('kp-hidden');
    entryTab = snap.entryTab;
    editingBag = snap.editingBag;
    lastSyncedEditingId = snap.editingBag?.id ?? null;
    savedCoffeePicker.setSelected(snap.editingBag ? [snap.editingBag.id] : []);
    lastParseResult = snap.lastParseResult;
    aiPasteEl.value = snap.aiPaste;
    nameEl.value = snap.name;
    roasterEl.value = snap.roaster;
    roasterDropdown.setSelected(snap.roaster ? [snap.roaster] : []);
    selectedOrigin = snap.origin;
    selectedRegion = snap.region;
    originDropdown.setSelected(selectedOrigin ? [selectedOrigin] : []);
    regionDropdown.setGroups(buildRegionGroups(selectedOrigin));
    regionDropdown.setSelected(selectedRegion ? [selectedRegion] : []);
    selectedRoast = snap.roastLevel;
    selectedProcess = snap.process;
    roastDateEl.value = snap.roastDate;
    notesEl.value = snap.notes;
    notesDropdown.setSelected(normalizeBagNotes(undefined, snap.notes, 10));
    varietalEl.value = snap.varietal;
    varietalDropdown.setSelected(
      snap.varietal
        .split(/[,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    );
    elevMEl.value = snap.elevM;
    selectedElevClass = snap.elevClass;
    weightEl.value = snap.weight;
    priceEl.value = snap.price;
    selectedSpecies = snap.species;
    selectedDecaf = snap.decaf;
    isBlend = snap.isBlend;
    isFrozen = snap.isFrozen;
    syncRoastUi();
    syncProcessUi();
    syncExtraControlsUi();
    syncPresetButtons();
    setLabDrawer(snap.labDrawerOpen);
    syncTabUi(Boolean(editingBag || (lastParseResult && lastParseResult.parsedFields.length > 0)));
    updateBagPreview();
  };

  const resetForm = (allowUndo = false, notifyClearEdit = false): void => {
    const captured = allowUndo ? captureUndoSnapshot() : null;
    const wasEditing = editingBag !== null;
    editingBag = null;
    lastSyncedEditingId = null;
    confirmDeleteEditing = false;
    lastParseResult = null;
    latestPhotoScan = null;
    photoCardEl.classList.add('kp-hidden');
    photoCardEl.innerHTML = '';
    savedCoffeePicker.setSelected([]);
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
    if (notifyClearEdit && (wasEditing || latestEntryVm?.editingCoffeeId)) {
      actions.onStartEditCoffee?.(null);
    }
    if (captured) {
      undoSnapshot = captured;
      undoBannerEl.classList.remove('kp-hidden');
    } else {
      hideUndoBanner();
    }
  };

  const startEditing = (bag: CoffeeBag, notifyAction = false): void => {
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
    lastSyncedEditingId = bag.id;
    confirmDeleteEditing = false;
    entryTab = 'manual';
    populateFormFromBag(bag);
    // BT-149: ALWAYS open Edit Saved Coffee on the Front of Bag (cardFlipped = false)!
    setLabDrawer(false);
    savedCoffeePicker.setSelected([bag.id]);
    syncTabUi(true);
    if (notifyAction && latestEntryVm?.editingCoffeeId !== bag.id) {
      actions.onStartEditCoffee?.(bag.id);
    }
    nameEl.focus();
  };

  const clearEditing = (): void => {
    // BT-149 & Sprint 13: Always reset cardFlipped = false and collapse transient drawers
    // whenever leaving #/entry so returning starts cleanly on the Hero Front of Bag above the fold!
    setLabDrawer(false);
    xbloomBarOpen = false;
    xbloomDrawerOpen = false;
    syncXBloomEntryUi();
    roastLearnOpen = false;
    processLearnOpen = false;
    roastLearnPanelEl.classList.add('kp-hidden');
    processLearnPanelEl.classList.add('kp-hidden');
    root.querySelectorAll<HTMLElement>('[data-entry-learn-toggle]').forEach((b) => {
      b.setAttribute('aria-expanded', 'false');
    });
    if (editingBag) {
      resetForm(false, false);
    }
  };

  const onSubmit = (ev: Event): void => {
    ev.preventDefault();
    const bag = buildBagFromForm(false);
    if (!bag) return;
    if (editingBag && actions.onUpdateCoffee) {
      actions.onUpdateCoffee(bag);
      resetForm(false, true);
      actions.onNavigate('gear');
      return;
    }
    actions.onSaveCoffee(bag, true);
    resetForm(false, false);
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-entry-edit-saved-toggle]')) {
      editSavedDrawerOpen = !editSavedDrawerOpen;
      editSavedToggleBtn.setAttribute('aria-expanded', editSavedDrawerOpen ? 'true' : 'false');
      savedWrapEl.classList.toggle(
        'kp-hidden',
        !editSavedDrawerOpen || (latestEntryVm?.coffees.length ?? 0) === 0,
      );
      return;
    }

    const saveModeBtn = target.closest<HTMLElement>('[data-entry-save-mode]');
    if (saveModeBtn?.dataset.entrySaveMode) {
      beanSaveMode = saveModeBtn.dataset.entrySaveMode === 'quick1' ? 'quick1' : 'save';
      root.querySelectorAll<HTMLElement>('[data-entry-save-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.entrySaveMode === beanSaveMode ? 'true' : 'false');
      });
      return;
    }

    const quickNoteChip = target.closest<HTMLElement>('[data-entry-quick-note]');
    if (quickNoteChip?.dataset.entryQuickNote) {
      const note = quickNoteChip.dataset.entryQuickNote;
      const existing = notesEl.value
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const hasNote = existing.some((s) => s.toLowerCase() === note.toLowerCase());
      const nextNotes = hasNote
        ? existing.filter((s) => s.toLowerCase() !== note.toLowerCase())
        : [...existing, note];
      notesEl.value = nextNotes.join(', ');
      quickNoteChip.setAttribute('aria-pressed', !hasNote ? 'true' : 'false');
      notesDropdown.setSelected(nextNotes);
      updateBagPreview();
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-entry-tab]');
    if (tabBtn && (tabBtn.dataset.entryTab === 'ai' || tabBtn.dataset.entryTab === 'manual')) {
      entryTab = tabBtn.dataset.entryTab;
      syncTabUi(Boolean(lastParseResult && lastParseResult.parsedFields.length > 0));
      return;
    }

    if (target.closest('[data-cancel-edit]')) {
      resetForm(false, true);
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
      syncPresetButtons();
      updateBagPreview();
      return;
    }

    const elevPresetBtn = target.closest<HTMLElement>('[data-elev-preset]');
    if (elevPresetBtn) {
      const metersRaw = elevPresetBtn.dataset.elevPreset ?? '';
      const cls = (elevPresetBtn.dataset.elevPresetClass || 'unknown') as ElevationClass;
      elevMEl.value = metersRaw;
      selectedElevClass = cls;
      syncExtraControlsUi();
      syncPresetButtons();
      updateBagPreview();
      return;
    }

    const weightPresetBtn = target.closest<HTMLElement>('[data-weight-preset]');
    if (weightPresetBtn && weightPresetBtn.dataset.weightPreset) {
      weightEl.value = weightPresetBtn.dataset.weightPreset;
      syncPresetButtons();
      updateBagPreview();
      return;
    }

    const specBtn = target.closest<HTMLElement>('[data-entry-species]');
    if (specBtn && specBtn.dataset.entrySpecies) {
      selectedSpecies = specBtn.dataset.entrySpecies as CoffeeSpecies;
      syncExtraControlsUi();
      return;
    }

    const caffQuickBtn = target.closest<HTMLElement>('[data-entry-caff-quick]');
    if (caffQuickBtn?.dataset.entryCaffQuick) {
      const key = caffQuickBtn.dataset.entryCaffQuick;
      if (key === 'half_caf') {
        halfCafSelected = true;
        selectedDecaf = 'ea_sugarcane';
      } else if (key === 'decaf') {
        halfCafSelected = false;
        selectedDecaf = selectedDecaf === 'none' ? 'ea_sugarcane' : selectedDecaf;
      } else {
        halfCafSelected = false;
        selectedDecaf = 'none';
      }
      syncExtraControlsUi();
      updateBagPreview();
      return;
    }

    const decafBtn = target.closest<HTMLElement>('[data-entry-decaf]');
    if (decafBtn && decafBtn.dataset.entryDecaf) {
      selectedDecaf = decafBtn.dataset.entryDecaf as DecafProcess;
      syncExtraControlsUi();
      updateBagPreview();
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
      actions.onPlayCardstockFlipRustle?.();
      setLabDrawer(!labDrawerOpen);
      return;
    }

    if (target.closest('[data-entry-photo-btn]')) {
      photoInputEl.click();
      return;
    }

    if (target.closest('[data-entry-photo-dismiss]')) {
      latestPhotoScan = null;
      photoCardEl.classList.add('kp-hidden');
      photoCardEl.innerHTML = '';
      return;
    }

    const learnBtn = target.closest<HTMLElement>('[data-entry-learn-toggle]');
    if (learnBtn?.dataset.entryLearnToggle) {
      if (learnBtn.dataset.entryLearnToggle === 'roast') {
        roastLearnOpen = !roastLearnOpen;
        learnBtn.setAttribute('aria-expanded', roastLearnOpen ? 'true' : 'false');
        roastLearnPanelEl.classList.toggle('kp-hidden', !roastLearnOpen);
      } else if (learnBtn.dataset.entryLearnToggle === 'process') {
        processLearnOpen = !processLearnOpen;
        learnBtn.setAttribute('aria-expanded', processLearnOpen ? 'true' : 'false');
        processLearnPanelEl.classList.toggle('kp-hidden', !processLearnOpen);
      }
      return;
    }

    if (target.closest('[data-entry-quick-brew]') || target.closest('[data-entry-quick-save]')) {
      const jumpStraightToBrew = Boolean(target.closest('[data-entry-quick-save]'));
      const rawName = nameEl.value.trim();
      if (beanSaveMode === 'quick1' || !rawName) {
        if (beanSaveMode === 'quick1' || !rawName) {
          actions.onToggleQuickBrewMode?.(true);
          actions.onUpdateQuickBrew?.({
            label: rawName || `${selectedRoast.replace('_', ' ')} ${selectedProcess}`.trim(),
            roastLevel: selectedRoast,
            process: selectedProcess,
            decaf: selectedDecaf !== 'none',
            elevationClass: selectedElevClass,
          });
          actions.onNavigate(jumpStraightToBrew ? 'brew' : 'gear');
          return;
        }
      }
      const bag = buildBagFromForm(false);
      if (!bag) return;
      actions.onToggleQuickBrewMode?.(false);
      actions.onSaveCoffee(bag, jumpStraightToBrew);
      if (!jumpStraightToBrew) {
        actions.onNavigate('gear');
      }
      resetForm(false, false);
      return;
    }

    if (target.closest('[data-save-only]')) {
      const bag = buildBagFromForm(false);
      if (!bag) return;
      actions.onSaveCoffee(bag, false);
      resetForm(false, false);
      return;
    }

    if (target.closest('[data-entry-delete-bag]')) {
      if (!editingBag || !actions.onDeleteCoffee) return;
      if (!confirmDeleteEditing) {
        confirmDeleteEditing = true;
        syncTabUi(true);
        return;
      }
      const idToDelete = editingBag.id;
      confirmDeleteEditing = false;
      actions.onDeleteCoffee(idToDelete);
      resetForm(false, true);
      actions.onNavigate('shelf');
      return;
    }

    if (target.closest('[data-save-rebought]')) {
      const freshBag = buildBagFromForm(true);
      if (!freshBag) return;
      actions.onSaveCoffee(freshBag, true);
      resetForm(false, true);
      return;
    }

    if (target.closest('[data-entry-undo]')) {
      restoreUndoSnapshot();
      return;
    }

    if (target.closest('[data-entry-undo-dismiss]')) {
      hideUndoBanner();
      return;
    }

    const clearInputBtn = target.closest<HTMLElement>('[data-clear-input]');
    if (clearInputBtn?.dataset.clearInput) {
      const targetId = clearInputBtn.dataset.clearInput;
      const inputEl = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${targetId}`);
      if (inputEl) {
        inputEl.value = '';
        if (targetId === 'bt-bag-roaster') {
          roasterDropdown.setSelected([]);
        }
        inputEl.focus();
        updateBagPreview();
      }
      return;
    }

    if (target.closest('[data-entry-optimize-xbloom]')) {
      const rawName = nameEl.value.trim();
      // BT-193: Honor "Just Brew 1 Cup (Don't Save)" so xBloom optimization never pollutes #/shelf!
      if (beanSaveMode === 'quick1') {
        actions.onToggleQuickBrewMode?.(true);
        actions.onUpdateQuickBrew?.({
          label: rawName || 'Quick 1-Cup xBloom',
          roastLevel: selectedRoast,
          process: selectedProcess,
          decaf: selectedDecaf !== 'none',
          elevationClass: selectedElevClass,
        });
        actions.onSelectMethod('xbloom');
        actions.onResetXBloomCardToScienceRecipe?.();
        actions.onNavigate('gear');
        return;
      }
      if (!rawName) {
        nameEl.classList.add('kp-input--invalid');
        nameEl.setAttribute('aria-invalid', 'true');
        errorEl.textContent = 'Enter your coffee name above to save & optimize an xBloom recipe (or switch to Just Brew 1 Cup).';
        errorEl.classList.remove('kp-hidden');
        nameEl.focus();
        return;
      }
      const bag = buildBagFromForm(false);
      if (!bag) return;
      if (actions.onOptimizeCustomBagForXBloom) {
        actions.onOptimizeCustomBagForXBloom(bag);
      } else {
        actions.onSaveCoffee(bag, false);
        actions.onSelectMethod('xbloom');
        actions.onResetXBloomCardToScienceRecipe?.();
        actions.onNavigate('gear');
      }
      resetForm(false, false);
      return;
    }

    if (target.closest('[data-entry-clear-all]')) {
      resetForm(true, true);
      aiCopyStatus.textContent = '';
      decodedXBloomCard = null;
      syncXBloomEntrySummary();
      return;
    }

    if (target.closest('[data-entry-xbloom-bar]')) {
      const currentlyOpen = xbloomBarOpen ?? latestEntryVm?.activeMethodId === 'xbloom';
      xbloomBarOpen = !currentlyOpen;
      syncXBloomEntryUi();
      return;
    }

    if (target.closest('[data-entry-xbloom-toggle]')) {
      xbloomBarOpen = true;
      xbloomDrawerOpen = !xbloomDrawerOpen;
      syncXBloomEntryUi();
      return;
    }

    if (target.closest('[data-entry-xbloom-ble]')) {
      if (latestEntryVm?.hardware?.xbloomConnectionState === 'connected') {
        void actions.onDisconnectXBloomBle?.();
      } else {
        void actions.onConnectXBloomBle?.();
      }
      return;
    }

    if (target.closest('[data-entry-scan-nfc]')) {
      xbloomBarOpen = true;
      xbloomDrawerOpen = true;
      syncXBloomEntryUi();
      if (actions.onScanXBloomNfc) {
        void Promise.resolve(actions.onScanXBloomNfc()).then((res) => {
          if (res && typeof res === 'object' && 'card' in res && 'coffee' in res) {
            applyDecodedXBloomImport(res);
          }
        });
      } else {
        xbloomFeedbackEl.textContent =
          'Web NFC scan requires Android Chrome. Paste a share link or pick a Reference Card below.';
        xbloomFeedbackEl.classList.remove('kp-hidden');
      }
      return;
    }

    if (target.closest('[data-entry-nfc-dismiss]')) {
      const activeUid =
        latestEntryVm?.hardware?.pendingNfcUid ||
        (latestEntryVm?.activeMethodId === 'xbloom'
          ? latestEntryVm?.hardware?.lastScannedNfcUid
          : null) ||
        null;
      dismissedNfcUid = activeUid;
      nfcBannerEl.classList.add('kp-hidden');
      return;
    }

    if (target.closest('[data-entry-nfc-load-xid]')) {
      const xidInput = nfcBannerEl.querySelector<HTMLInputElement>('#bt-entry-xid-input');
      const xidFeedback = nfcBannerEl.querySelector<HTMLElement>('[data-entry-nfc-xid-feedback]');
      const rawVal = xidInput?.value.trim() ?? '';
      if (!rawVal) {
        if (xidFeedback) {
          xidFeedback.textContent = 'Enter a Pod XID (e.g. VER001) or paste an xBloom share link.';
          xidFeedback.classList.remove('kp-hidden');
        }
        xidInput?.focus();
        return;
      }
      const importer = actions.onImportXBloomSharePayload ?? actions.onImportXBloomPayload;
      if (importer) {
        void Promise.resolve(importer(rawVal, false)).then((res) => {
          if (res && typeof res === 'object' && 'card' in res && 'coffee' in res) {
            applyDecodedXBloomImport(res);
            if (xidFeedback) {
              xidFeedback.textContent = 'xBloom card recipe loaded and linked!';
              xidFeedback.classList.remove('kp-hidden');
            }
          } else {
            try {
              applyDecodedXBloomImport(parseXBloomCardToCoffeeAndRecipe(rawVal));
            } catch {
              if (xidFeedback) {
                xidFeedback.textContent =
                  'Linked Pod XID. Snap the card front photo or type the Coffee Name below.';
                xidFeedback.classList.remove('kp-hidden');
              }
            }
          }
        });
      } else {
        try {
          applyDecodedXBloomImport(parseXBloomCardToCoffeeAndRecipe(rawVal));
        } catch {
          if (xidFeedback) {
            xidFeedback.textContent =
              'Could not decode that link directly. Snap the card front photo or type the Coffee Name below.';
            xidFeedback.classList.remove('kp-hidden');
          }
        }
      }
      return;
    }

    if (target.closest('[data-entry-xbloom-apply]')) {
      const raw = xbloomInputEl.value.trim();
      if (!raw) {
        xbloomFeedbackEl.textContent = 'Paste an xBloom share link, recipe JSON, or NDEF hex first.';
        xbloomFeedbackEl.classList.remove('kp-hidden');
        return;
      }
      if (actions.onImportXBloomPayload) {
        void Promise.resolve(actions.onImportXBloomPayload(raw, false)).then((res) => {
          if (res && typeof res === 'object' && 'card' in res && 'coffee' in res) {
            applyDecodedXBloomImport(res);
          } else {
            try {
              applyDecodedXBloomImport(parseXBloomCardToCoffeeAndRecipe(raw));
            } catch {
              xbloomFeedbackEl.textContent = 'Could not decode xBloom payload. Check share URL or JSON format.';
              xbloomFeedbackEl.classList.remove('kp-hidden');
            }
          }
        });
      } else {
        try {
          applyDecodedXBloomImport(parseXBloomCardToCoffeeAndRecipe(raw));
        } catch {
          xbloomFeedbackEl.textContent = 'Could not decode xBloom payload. Check share URL or JSON format.';
          xbloomFeedbackEl.classList.remove('kp-hidden');
        }
      }
      return;
    }

    const xbPresetBtn = target.closest<HTMLElement>('[data-entry-xb-preset]');
    if (xbPresetBtn?.dataset.entryXbPreset) {
      const pid = xbPresetBtn.dataset.entryXbPreset;
      const fromAction = actions.onSelectBuiltinXBloomCard?.(pid, false);
      if (fromAction && typeof fromAction === 'object' && 'card' in fromAction) {
        applyDecodedXBloomImport(fromAction);
      } else {
        const ref = (latestEntryVm?.hardware?.builtinReferenceCards ?? BUILTIN_XBLOOM_REFERENCE_CARDS).find(
          (p) => p.id === pid,
        );
        if (ref) {
          const parsedRef = parseXBloomCardToCoffeeAndRecipe(JSON.stringify(ref.card));
          applyDecodedXBloomImport({
            ...parsedRef,
            coffee: { ...parsedRef.coffee, ...ref.bag },
          });
        }
      }
      return;
    }

    if (target.closest('[data-entry-xbloom-brew]')) {
      const bag = buildBagFromForm();
      if (!bag) return;
      if (decodedXBloomCard) {
        actions.onUpdateActiveXBloomCard?.(decodedXBloomCard);
      }
      actions.onSaveCoffee(bag, true);
      actions.onSelectMethod('xbloom' as Parameters<UiActions['onSelectMethod']>[0]);
      resetForm();
      decodedXBloomCard = null;
      syncXBloomEntrySummary();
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

  const tryHydrateSavedCoffeeByName = (trigger: 'input' | 'change'): boolean => {
    if (editingBag !== null) return false;
    const coffees = latestEntryVm?.coffees ?? [];
    if (coffees.length === 0) return false;
    const typedName = nameEl.value.trim().toLowerCase();
    if (!typedName) return false;

    const exactMatches = coffees.filter((c) => c.name.trim().toLowerCase() === typedName);
    if (exactMatches.length === 0) return false;

    const typedRoaster = roasterEl.value.trim().toLowerCase();
    const roasterMatch = typedRoaster
      ? exactMatches.find((c) => c.roaster.trim().toLowerCase() === typedRoaster)
      : undefined;
    const chosen =
      roasterMatch ?? (exactMatches.length === 1 || trigger === 'change' ? exactMatches[0] : undefined);
    if (!chosen) return false;

    startEditing(chosen, true);
    return true;
  };

  const onFormFieldInput = (ev: Event): void => {
    hideUndoBanner();
    const target = ev.target as HTMLElement | null;
    if (target?.classList.contains('kp-input--invalid')) {
      target.classList.remove('kp-input--invalid');
      target.removeAttribute('aria-invalid');
    }
    if (target === nameEl && tryHydrateSavedCoffeeByName('input')) {
      return;
    }
    if (target === roasterEl) {
      const v = roasterEl.value.trim();
      roasterDropdown.setSelected(v ? [v] : []);
    } else if (target === notesEl) {
      notesDropdown.setSelected(normalizeBagNotes(undefined, notesEl.value, 10));
    } else if (target === varietalEl) {
      varietalDropdown.setSelected(
        varietalEl.value
          .split(/[,;/]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (target === weightEl || target === elevMEl) {
      syncPresetButtons();
    }
    updateBagPreview();
  };

  const onNameFieldChange = (): void => {
    tryHydrateSavedCoffeeByName('change');
  };

  const onAiPasteInput = (): void => {
    hideUndoBanner();
    aiParseBtn.classList.add('bt-btn--terracotta');
    aiParseBtn.classList.remove('bt-btn--clay');
  };

  const xbloomBarBtn = root.querySelector('#bt-entry-xbloom-bar') as HTMLButtonElement;
  const xbloomBodyEl = root.querySelector('[data-entry-xbloom-body]') as HTMLElement;
  const xbloomToggleBtn = root.querySelector('#bt-entry-xbloom-toggle') as HTMLButtonElement;
  const xbloomCapEl = root.querySelector('[data-entry-nfc-cap]') as HTMLElement;
  const xbloomDrawerEl = root.querySelector('[data-entry-xbloom-drawer]') as HTMLElement;
  const xbloomInputEl = root.querySelector('#bt-entry-xbloom-input') as HTMLTextAreaElement;
  const xbloomPresetsEl = root.querySelector('[data-entry-xbloom-presets]') as HTMLElement;
  const xbloomSummaryEl = root.querySelector('[data-entry-xbloom-summary]') as HTMLElement;
  const xbloomSpecEl = root.querySelector('[data-entry-xbloom-spec]') as HTMLElement;
  const xbloomFeedbackEl = root.querySelector('[data-entry-xbloom-feedback]') as HTMLElement;

  const syncXBloomEntrySummary = (): void => {
    if (!decodedXBloomCard) {
      xbloomSummaryEl.classList.add('kp-hidden');
      return;
    }
    const c = decodedXBloomCard;
    const sumMl = c.pours.reduce((s, p) => s + p.volumeMl, 0);
    const pct = c.totalWaterMl > 0 ? ((sumMl / c.totalWaterMl) * 100).toFixed(0) : '100';
    const stepStr =
      c.model === 'studio'
        ? `Studio Step ${c.grindSize ?? '--'} · ${c.rpm} RPM`
        : `Original Step ${c.grindSize ?? '--'}`;
    xbloomSpecEl.textContent = `${stepStr} · ${c.doseG.toFixed(1)}g : ${c.totalWaterMl}mL (1:${c.ratio.toFixed(1)}) · ${c.pours.length} Pours = ${pct}%`;
    xbloomSummaryEl.classList.remove('kp-hidden');
  };

  const syncXBloomEntryUi = (): void => {
    const isBarOpen =
      xbloomBarOpen ?? (latestEntryVm?.activeMethodId === 'xbloom' || xbloomDrawerOpen);
    xbloomBarBtn.setAttribute('aria-expanded', isBarOpen ? 'true' : 'false');
    xbloomBodyEl.classList.toggle('kp-hidden', !isBarOpen);
    xbloomToggleBtn.setAttribute('aria-expanded', xbloomDrawerOpen ? 'true' : 'false');
    xbloomDrawerEl.classList.toggle('kp-hidden', !xbloomDrawerOpen);
    const hw = latestEntryVm?.hardware;
    const nfcSupported = hw ? hw.webNfcSupported : typeof window !== 'undefined' && 'NDEFReader' in window;
    xbloomCapEl.textContent = nfcSupported
      ? 'Android Chrome NFC Ready · Tap Scan xBloom NFC Card or paste a share link'
      : 'Desktop / iOS: Paste xBloom Share Link, JSON, or Pick Reference Card';
    const presets =
      hw?.builtinReferenceCards && hw.builtinReferenceCards.length > 0
        ? hw.builtinReferenceCards
        : BUILTIN_XBLOOM_REFERENCE_CARDS;
    xbloomPresetsEl.innerHTML = presets
      .map(
        (preset) =>
          `<button type="button" class="kp-ticket kp-ticket--btn" data-entry-xb-preset="${escapeHtml(preset.id)}">${escapeHtml(preset.label)}</button>`,
      )
      .join('');
    syncXBloomEntrySummary();
  };

  const applyDecodedXBloomImport = (parsed: ParsedXBloomImport): void => {
    resetManualFieldsOnly();
    decodedXBloomCard = parsed.card;
    const touchedLab = populateFormFromBag(parsed.coffee);
    if (touchedLab) setLabDrawer(true);
    entryTab = 'manual';
    aiPaneEl.classList.add('kp-hidden');
    form.classList.remove('kp-hidden');
    root.querySelectorAll<HTMLElement>('[data-entry-tab]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.entryTab === 'manual' ? 'true' : 'false');
    });
    xbloomDrawerOpen = true;
    xbloomFeedbackEl.classList.add('kp-hidden');
    syncXBloomEntryUi();
    updateBagPreview();
  };

  syncExtraControlsUi();
  syncXBloomEntryUi();
  setLabDrawer(false);
  updateBagPreview();

  const renderPhotoScanCard = (scan: BagPhotoScanResult | null): void => {
    latestPhotoScan = scan;
    if (!scan) {
      photoCardEl.classList.add('kp-hidden');
      photoCardEl.innerHTML = '';
      return;
    }
    photoCardEl.classList.remove('kp-hidden');
    photoCardEl.innerHTML = `
      <div class="bt-entry-photo-card__inner">
        ${scan.previewDataUrl ? `<img src="${escapeHtml(scan.previewDataUrl)}" class="bt-entry-photo-card__thumb" alt="Uploaded coffee bag photo" width="58" height="72" />` : ''}
        <div class="bt-entry-photo-card__copy">
          <div class="bt-row bt-row--between" style="flex-wrap:nowrap;gap:8px;">
            <strong style="font-size:0.9rem;">Bag Photo Read (${escapeHtml(scan.methodUsed || 'Local Scan')})</strong>
            <button type="button" class="bt-icon-action" data-entry-photo-dismiss="1" aria-label="Dismiss photo preview">
              ${renderUiIcon('close', { size: 16 })}
            </button>
          </div>
          <p class="kp-hint" style="font-size:0.8125rem;">${escapeHtml(scan.guidance)}</p>
        </div>
      </div>
    `;
  };

  const onPhotoFileChange = (): void => {
    const file = photoInputEl.files?.[0];
    if (!file) return;
    photoInputEl.value = '';
    if (actions.onScanBagPhoto) {
      void Promise.resolve(actions.onScanBagPhoto(file)).then((res) => {
        if (!res) return;
        renderPhotoScanCard(res);
        if (res.detectedXbloomUrl && actions.onImportXBloomPayload) {
          void Promise.resolve(actions.onImportXBloomPayload(res.detectedXbloomUrl, false)).then(
            (xb) => {
              if (xb && typeof xb === 'object' && 'card' in xb && 'coffee' in xb) {
                applyDecodedXBloomImport(xb);
              }
            },
          );
          return;
        }
        if (res.parsedBag) {
          entryTab = 'manual';
          populateFormFromBag(res.parsedBag);
          setLabDrawer(false);
          syncTabUi(true);
        }
      });
    } else {
      const url = typeof URL !== 'undefined' ? URL.createObjectURL(file) : '';
      const stem = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      renderPhotoScanCard({
        previewDataUrl: url,
        extractedText: stem,
        parsedBag: stem ? { name: stem } : null,
        methodUsed: 'Filename Preview',
        guidance: 'Photo attached! Copy text with iOS Live Text or Google Lens, or type the coffee name below.',
      });
      if (stem && !nameEl.value.trim()) {
        nameEl.value = stem;
        updateBagPreview();
      }
    }
  };

  aiPasteEl.addEventListener('input', onAiPasteInput);
  photoInputEl.addEventListener('change', onPhotoFileChange);
  nameEl.addEventListener('change', onNameFieldChange);
  form.addEventListener('input', onFormFieldInput);
  form.addEventListener('submit', onSubmit);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  let lastRoasterListKey = '';
  let lastCoffeeListKey = '';
  let lastSavedPickerKey = '';
  let lastSavedCatalogKey = '';

  const formatShortNfcUid = (uid: string): string => {
    const clean = uid.trim().toUpperCase();
    if (clean.length <= 14) return clean;
    const parts = clean.split(':').filter(Boolean);
    if (parts.length >= 4) {
      return `${parts[0]}:${parts[1]}:${parts[parts.length - 2]}:${parts[parts.length - 1]}`;
    }
    return `${clean.slice(0, 6)}:${clean.slice(-6)}`;
  };

  const syncNfcUidBanner = (vm: UiViewModel): void => {
    const hw = vm.hardware;
    const rawUid = (
      hw?.pendingNfcUid ||
      (vm.activeMethodId === 'xbloom' ? hw?.lastScannedNfcUid : null) ||
      ''
    ).trim();
    if (rawUid && dismissedNfcUid && rawUid !== dismissedNfcUid) {
      dismissedNfcUid = null;
    }
    if (!rawUid || rawUid === dismissedNfcUid) {
      nfcBannerEl.classList.add('kp-hidden');
      lastNfcBannerSig = '';
      return;
    }
    const card = hw?.activeXBloomCard ?? null;
    const hasDecodedPours = Boolean(card && card.pours.length > 0);
    const podId = (hw?.lastMachineScannedPodId ?? '').trim();
    const sig = `${rawUid}|${hasDecodedPours ? `${card?.pours.length}:${card?.doseG}:${card?.grindSize}` : 'factory'}|${podId}`;
    nfcBannerEl.classList.remove('kp-hidden');
    if (sig === lastNfcBannerSig) return;
    lastNfcBannerSig = sig;

    const shortUid = formatShortNfcUid(rawUid);
    if (hasDecodedPours && card) {
      const totalWater = card.pours.reduce((sum, p) => sum + (Number(p.volumeMl) || 0), 0);
      const ratioStr = card.doseG > 0 && totalWater > 0 ? (totalWater / card.doseG).toFixed(1) : '16.0';
      const grindLabel =
        typeof card.grindSize === 'number' && card.grindSize > 0
          ? String(card.grindSize)
          : 'Calibrated';
      nfcBannerEl.innerHTML = `
        <div class="bt-entry-nfc-banner__head">
          <strong class="bt-entry-nfc-banner__title bt-tnum">${renderUiIcon('nfcCard', { size: 17 })} <span>xBloom Card ${escapeHtml(shortUid)} Linked &middot; ${card.pours.length}-Pour Recipe Loaded (${card.doseG.toFixed(1)}g &middot; 1:${ratioStr} &middot; Grind ${escapeHtml(grindLabel)})</span></strong>
          <button type="button" class="bt-icon-action bt-entry-nfc-banner__close" data-entry-nfc-dismiss="1" aria-label="Dismiss xBloom card banner">${renderUiIcon('close', { size: 16 })}</button>
        </div>
        <p class="bt-entry-nfc-banner__copy">Physical xBloom chips store brew parameters (not printed bean text). Tap <strong>Snap Card Front Photo</strong> or type the Coffee Name once to permanently remember Card ${escapeHtml(shortUid)}!</p>
        <div class="bt-entry-nfc-banner__actions">
          <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-photo-btn="1">
            ${renderUiIcon('cameraScan', { size: 16 })}
            <span>Snap Card Front Photo</span>
          </button>
        </div>
      `;
    } else {
      nfcBannerEl.innerHTML = `
        <div class="bt-entry-nfc-banner__head">
          <strong class="bt-entry-nfc-banner__title bt-tnum">${renderUiIcon('nfcCard', { size: 17 })} <span>xBloom Card ${escapeHtml(shortUid)} Detected &amp; Linked to xBloom Brewer${podId ? ` (${escapeHtml(podId)})` : ''}</span></strong>
          <button type="button" class="bt-icon-action bt-entry-nfc-banner__close" data-entry-nfc-dismiss="1" aria-label="Dismiss xBloom card banner">${renderUiIcon('close', { size: 16 })}</button>
        </div>
        <div class="bt-entry-nfc-banner__actions">
          <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-entry-photo-btn="1">
            ${renderUiIcon('cameraScan', { size: 16 })}
            <span>Snap Card Front Photo</span>
          </button>
        </div>
        <div class="bt-entry-nfc-xid-row">
          <label class="kp-sr-only" for="bt-entry-xid-input">Pod XID or xBloom Share Link</label>
          <input id="bt-entry-xid-input" class="kp-input bt-entry-nfc-xid-input" type="text" value="${escapeHtml(podId)}" placeholder="Pod XID on card (e.g. VER001) or share-h5.xbloom.com link" />
          <button type="button" class="bt-btn bt-btn--compact bt-btn--forest bt-entry-nfc-xid-btn" data-entry-nfc-load-xid="1">
            <span>Load Recipe</span>
          </button>
        </div>
        <p class="bt-entry-nfc-banner__feedback kp-hidden" data-entry-nfc-xid-feedback="1" role="status"></p>
        <p class="bt-entry-nfc-banner__tip">Connected to your xBloom over Bluetooth? Tap this card on top of the xBloom machine: xBloom reads the raw chip and pushes the Pod XID &amp; settings straight back here, binding Card ${escapeHtml(shortUid)} forever!</p>
      `;
    }
  };

  const update = (vm: UiViewModel): void => {
    latestEntryVm = vm;
    syncXBloomEntryUi();
    syncNfcUidBanner(vm);

    // BT-148 & BT-189: Only reveal Saved Coffee picker when Edit Saved was intentionally opened
    savedWrapEl.classList.toggle(
      'kp-hidden',
      (!editSavedDrawerOpen && editingBag === null) || vm.coffees.length === 0,
    );
    const activeBrewerName =
      vm.brewMethods.find((m) => m.id === vm.activeMethodId)?.shortName ?? vm.activeMethodId;
    brewNowCtaEl.textContent = `1-Tap Brew Now on ${activeBrewerName}`;
    const savedKey = vm.coffees
      .map(
        (c) =>
          `${c.id}:${c.name}:${c.roaster}:${c.origin}:${c.roastLevel}:${c.process}:${c.bagWeightG ?? ''}:${c.price ?? ''}:${c.finished ? 1 : 0}`,
      )
      .join('|');
    if (savedKey !== lastSavedPickerKey) {
      lastSavedPickerKey = savedKey;
      savedCoffeePicker.setGroups(buildSavedCoffeeGroups(vm.coffees));
    }

    // BT-148 & BT-149: Sync external #/entry?edit=<id> (vm.editingCoffeeId) cleanly into Edit mode on Front of Bag
    if ('editingCoffeeId' in vm) {
      const targetEditId = vm.editingCoffeeId ?? null;
      if (targetEditId && targetEditId !== editingBag?.id && targetEditId !== lastSyncedEditingId) {
        const targetBag = vm.coffees.find(
          (c) => c.id === targetEditId || c.coffeeId === targetEditId,
        );
        if (targetBag) {
          startEditing(targetBag, false);
        }
      } else if (targetEditId === null && editingBag !== null && lastSyncedEditingId !== null) {
        resetForm(false, false);
      }
    }
    const roasters = buildNormalizedSavedRoasters(vm.coffees);
    const rKey = roasters.join('|');
    if (rKey !== lastRoasterListKey) {
      lastRoasterListKey = rKey;
      savedRoasters = roasters;
      roasterDatalistEl.innerHTML = roasters
        .map((r) => `<option value="${escapeHtml(r)}"></option>`)
        .join('');
      roasterDropdown.setGroups(buildRoasterGroups());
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
    const origMap = new Map<string, string>();
    const regMap = new Map<string, string>();
    for (const c of vm.coffees) {
      const norm = normalizeSavedOriginAndRegion(c.origin, c.region);
      if (norm.country) {
        const ck = norm.country.toLowerCase();
        if (!origMap.has(ck)) origMap.set(ck, norm.country);
      }
      if (norm.region) {
        const rk = norm.region.toLowerCase();
        if (!regMap.has(rk)) regMap.set(rk, norm.region);
      }
    }
    const origs = [...origMap.values()].sort((a, b) => a.localeCompare(b));
    const regs = [...regMap.values()].sort((a, b) => a.localeCompare(b));
    const vars = buildNormalizedSavedVarietals(vm.coffees);
    const nts = [
      ...new Set(
        vm.coffees.flatMap((c) => normalizeBagNotes(c.bagNotes, c.bagNotesRaw, 10)),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const catKey = `${origs.join('|')}~${regs.join('|')}~${vars.join('|')}~${nts.join('|')}`;
    if (catKey !== lastSavedCatalogKey) {
      lastSavedCatalogKey = catKey;
      savedOrigins = origs;
      savedRegions = regs;
      savedVarietals = vars;
      savedNotes = nts;
      originDropdown.setGroups(buildOriginGroups());
      regionDropdown.setGroups(buildRegionGroups(selectedOrigin));
      varietalDropdown.setGroups(buildVarietalGroups());
      notesDropdown.setGroups(buildNotesGroups());
    }
    if (vm.lastBagPhotoScan && vm.lastBagPhotoScan !== latestPhotoScan) {
      renderPhotoScanCard(vm.lastBagPhotoScan);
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
      savedCoffeePicker.dispose();
      roasterDropdown.dispose();
      originDropdown.dispose();
      regionDropdown.dispose();
      notesDropdown.dispose();
      varietalDropdown.dispose();
      aiPasteEl.removeEventListener('input', onAiPasteInput);
      photoInputEl.removeEventListener('change', onPhotoFileChange);
      nameEl.removeEventListener('change', onNameFieldChange);
      form.removeEventListener('input', onFormFieldInput);
      form.removeEventListener('submit', onSubmit);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
