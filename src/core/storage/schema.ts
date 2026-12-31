/**
 * Canonical Legacy & Current Storage Schemas for BeanTelligence / NeuroBrew.
 *
 * Covers:
 * - Build-145 History CSV (111 canonical columns)
 * - v6 History CSV (111 + 18 = 129 canonical columns)
 * - Build-145 / v6 Prices CSV (17 + 1 = 18 canonical columns)
 * - Shops CSV (26 canonical columns)
 * - All 18 `brew-and-cup-*-v1` storage keys + `brew-and-cup-aroma-kit-v1`
 * - Lossless enum & display-name mappers
 * - Pure-TS CRC-32 checksum utility
 */

import type {
  BrewTechniqueId,
  CoffeeSpecies,
  DecafProcess,
  DialInSymptomId,
  ElevationClass,
  ExperienceLevel,
  LegacyExperienceLevel,
  LegacyRecordMethodId,
  ProcessMethod,
  RoastLevel,
} from '../contracts';
import { ALL_DIAL_IN_SYMPTOM_IDS } from '../contracts';

// ---------------------------------------------------------------------------
// 1. Canonical CSV Column Lists (EXACT Legacy Ordering)
// ---------------------------------------------------------------------------

/** Exact 111 columns from NeuroBrew / BeanTelligence Build-145. */
export const HISTORY_BUILD_145_COLUMNS = [
  'schema_version',
  'id',
  'coffee_id',
  'saved_at',
  'cupping_date',
  'mode',
  'roaster',
  'coffee_name',
  'origin',
  'process',
  'roast_level',
  'elevation_class',
  'roast_date',
  'days_since_roast',
  'varietal',
  'bag_notes',
  'brew_method',
  'brew_attempt',
  'brew_dose_g',
  'brew_water_g',
  'brew_ratio',
  'brew_ratio_recommended',
  'brew_temp_f',
  'brew_temp_c',
  'brew_temp_recommended_f',
  'brew_grind_target_um',
  'brew_grind_setting',
  'brew_time_s',
  'brew_adjustment',
  'fragrance_aroma',
  'flavor',
  'aftertaste',
  'acidity',
  'body',
  'balance',
  'overall',
  'acidity_intensity',
  'body_intensity',
  'uniformity',
  'clean_cup',
  'sweetness',
  'taint_cups',
  'fault_cups',
  'defect_deduction',
  'total_score',
  'score_kind',
  'aroma_vials',
  'note_fragrance_aroma',
  'note_flavor',
  'note_aftertaste',
  'note_acidity',
  'note_body',
  'note_balance',
  'note_overall',
  'defect_notes',
  'general_notes',
  'elevation_m',
  'words_fragrance_aroma',
  'words_flavor',
  'words_aftertaste',
  'decaf',
  'brew_actual_time_s',
  'brew_agitation',
  'brew_water_type',
  'brew_filter',
  'brew_grinder_type',
  'brew_grinder_name',
  'brew_pour_notes',
  'cool_acidity',
  'cool_sweetness',
  'cool_bitterness',
  'brew_out_g',
  'brew_tds_pct',
  'brew_ey_pct',
  'brew_technique',
  'brew_technique_detail',
  'words_acidity',
  'words_body',
  'aftertaste_length',
  'aroma_kit',
  'blend',
  'details_guessed',
  'water_alkalinity_mgl',
  'water_hardness_mgl',
  'my_rating_stars',
  'dial_symptom',
  'dial_change',
  'dial_from_id',
  'dial_locked',
  'setup_json',
  'make_again',
  'q_smell',
  'q_taste',
  'q_aftertaste',
  'q_acidity',
  'q_sweetness',
  'q_body',
  'flavors_liked',
  'flavors_not_liked',
  'fragrance',
  'aroma',
  'note_aroma',
  'note_sweetness',
  'first_flavor',
  'first_aftertaste',
  'first_acidity',
  'first_sweetness',
  'first_body',
  'first_overall',
  'cva_retasted',
  'defect_type',
] as const;

/** Exact 18 additional columns introduced in BeanTelligence v6. */
export const HISTORY_V6_EXTRA_COLUMNS = [
  'fix_symptom',
  'vs_acidity',
  'vs_body',
  'vs_sweetness',
  'brew_ey_model',
  'species',
  'decaf_process',
  'is_frozen',
  'frozen_date',
  'freeze_days_offset',
  'brew_style',
  'brew_ey_total_pct',
  'recipe_adaptation_json',
  'sweetness_intensity',
  'bitterness_intensity',
  'astringency_intensity',
  'clarity_intensity',
  'cva_intensity_json',
] as const;

/** Full 129 canonical History CSV columns. */
export const HISTORY_CANONICAL_COLUMNS: readonly string[] = [
  ...HISTORY_BUILD_145_COLUMNS,
  ...HISTORY_V6_EXTRA_COLUMNS,
];

export const HISTORY_CANONICAL_SET = new Set<string>(HISTORY_CANONICAL_COLUMNS);

/** Exact 17 Build-145 Prices CSV columns. */
export const PRICES_BUILD_145_COLUMNS = [
  'coffee',
  'roaster',
  'currency',
  'bag price',
  'bag size',
  'size unit',
  'dose (g)',
  'cost per cup',
  'cups per day',
  'cost per month',
  'date',
  'kind',
  'roast date',
  'finished',
  'city',
  'state',
  'roast level',
] as const;

/** Full 18 canonical Prices CSV columns (adds `rem_g`). */
export const PRICES_CANONICAL_COLUMNS: readonly string[] = [
  ...PRICES_BUILD_145_COLUMNS,
  'rem_g',
];

export const PRICES_CANONICAL_SET = new Set<string>(PRICES_CANONICAL_COLUMNS);

/** Full 26 canonical Shops CSV columns. */
export const SHOPS_CANONICAL_COLUMNS = [
  'row',
  'date',
  'shop',
  'city',
  'region',
  'country',
  'drink',
  'menu name',
  'hot or iced',
  'size',
  'amount',
  'unit',
  'currency',
  'price',
  'overall',
  'beans',
  'order again',
  'worth the price',
  'favorite',
  'notes',
  'milk',
  'extra shots',
  'flavor',
  'how ordered',
  'strength',
  'sweetness',
] as const;

export const SHOPS_CANONICAL_SET = new Set<string>(SHOPS_CANONICAL_COLUMNS);

// ---------------------------------------------------------------------------
// 2. Canonical Storage Keys (`brew-and-cup-*-v1`)
// ---------------------------------------------------------------------------

export const STORAGE_KEYS = {
  draft: 'brew-and-cup-draft-v1',
  history: 'brew-and-cup-history-v1',
  lastBackup: 'brew-and-cup-last-backup-v1',
  historyRemoved: 'brew-and-cup-history-removed-v1',
  historyEdited: 'brew-and-cup-history-edited-v1',
  historyAdded: 'brew-and-cup-history-added-v1',
  historyAddedIds: 'brew-and-cup-history-addedids-v1',
  prices: 'brew-and-cup-prices-v1',
  pricesChanges: 'brew-and-cup-prices-changes-v1',
  shops: 'brew-and-cup-shops-v1',
  shopsChanges: 'brew-and-cup-shops-changes-v1',
  shopDraft: 'brew-and-cup-shopdraft-v1',
  every: 'brew-and-cup-every-v1',
  prefsMirror: 'brew-and-cup-prefs-mirror-v1',
  academy: 'brew-and-cup-academy-v1',
  migrationMeta: 'brew-and-cup-migration-meta-v1',
  safetySnapshot: 'brew-and-cup-safety-snapshot-v1',
  difluidAuth: 'brew-and-cup-difluid-auth-v1',
  aromaKit: 'brew-and-cup-aroma-kit-v1',
} as const;

export const ORDERED_V6_KEYS: readonly string[] = [
  STORAGE_KEYS.draft,
  STORAGE_KEYS.history,
  STORAGE_KEYS.lastBackup,
  STORAGE_KEYS.historyRemoved,
  STORAGE_KEYS.historyEdited,
  STORAGE_KEYS.historyAdded,
  STORAGE_KEYS.historyAddedIds,
  STORAGE_KEYS.prices,
  STORAGE_KEYS.pricesChanges,
  STORAGE_KEYS.shops,
  STORAGE_KEYS.shopsChanges,
  STORAGE_KEYS.shopDraft,
  STORAGE_KEYS.every,
  STORAGE_KEYS.prefsMirror,
  STORAGE_KEYS.academy,
  STORAGE_KEYS.migrationMeta,
  STORAGE_KEYS.safetySnapshot,
  STORAGE_KEYS.difluidAuth,
];

// ---------------------------------------------------------------------------
// 3. Bidirectional Mappers (Legacy CSV Strings <-> Canonical Types)
// ---------------------------------------------------------------------------

export function mapLegacyLevelToExperience(
  legacy?: string | null,
): ExperienceLevel {
  const s = (legacy ?? '').trim().toLowerCase();
  if (s === 'expert' || s === 'pro') return 'expert';
  if (s === 'comfortable' || s === 'enthusiast' || s === 'curious')
    return 'enthusiast';
  return 'newbie';
}

export function mapExperienceToLegacyLevel(
  level: ExperienceLevel,
): LegacyExperienceLevel {
  if (level === 'expert') return 'expert';
  if (level === 'enthusiast') return 'comfortable';
  return 'new';
}

const METHOD_DISPLAY_BY_ID: Record<LegacyRecordMethodId, string> = {
  v60: 'Hario V60',
  kalita: 'Kalita Wave',
  chemex: 'Chemex',
  switch: 'Hario Switch',
  clever: 'Clever Dripper',
  siphon: 'Siphon',
  aeropress: 'AeroPress',
  press: 'French press',
  moka: 'Moka pot',
  turkish: 'Turkish',
  phin: 'Vietnamese Phin',
  espresso: 'Espresso',
  drip: 'Drip machine',
  cold: 'Cold brew',
  xbloom: 'xBloom Studio',
  orea_v4: 'Orea V3 / V4',
  origami: 'Origami Dripper',
  april: 'April Brewer',
  fellow_stagg_x: 'Fellow Stagg [X]',
  cafec_deep_27: 'Cafec Deep 27',
  timemore_b75: 'Timemore B75',
  nextlevel_pulsar: 'NextLevel Pulsar',
  ceado_hoop: 'Ceado Hoop',
  fellow_aiden: 'Fellow Aiden',
  flair_58: 'Flair 58 Lever',
  philips5500: 'Philips 5500 LatteGo',
  cupping: 'SCA cupping',
};

export function normalizeMethodId(raw?: string | null): LegacyRecordMethodId {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return 'v60';
  if (
    s === 'xbloom' ||
    s.includes('xbloom') ||
    s.includes('omni dripper') ||
    s.includes('xpod')
  ) {
    return 'xbloom';
  }
  if (s === 'orea_v4' || s.includes('orea')) return 'orea_v4';
  if (s === 'origami' || s.includes('origami')) return 'origami';
  if (s === 'april' || /\bapril\b/.test(s)) return 'april';
  if (
    s === 'fellow_stagg_x' ||
    s.includes('stagg [x]') ||
    s.includes('stagg x') ||
    s.includes('stagg_x')
  ) {
    return 'fellow_stagg_x';
  }
  if (
    s === 'cafec_deep_27' ||
    s.includes('deep 27') ||
    s.includes('deep_27') ||
    s.includes('deep27')
  ) {
    return 'cafec_deep_27';
  }
  if (s === 'timemore_b75' || s.includes('b75')) return 'timemore_b75';
  if (s === 'nextlevel_pulsar' || s.includes('pulsar') || s.includes('nextlevel')) {
    return 'nextlevel_pulsar';
  }
  if (s === 'ceado_hoop' || s.includes('ceado') || /\bhoop\b/.test(s)) {
    return 'ceado_hoop';
  }
  if (s === 'fellow_aiden' || s.includes('aiden')) return 'fellow_aiden';
  if (s === 'flair_58' || s.includes('flair')) return 'flair_58';
  if (s === 'v60' || s.includes('v60') || s.includes('cone pour')) return 'v60';
  if (s === 'kalita' || s.includes('kalita') || s.includes('wave'))
    return 'kalita';
  if (s === 'chemex' || s.includes('chemex')) return 'chemex';
  if (s === 'switch' || s.includes('switch')) return 'switch';
  if (s === 'clever' || s.includes('clever')) return 'clever';
  if (s === 'siphon' || s.includes('siphon') || s.includes('syphon') || s.includes('vacuum'))
    return 'siphon';
  if (s === 'aeropress' || s.includes('aero')) return 'aeropress';
  if (s === 'press' || s.includes('french') || s.includes('plunger'))
    return 'press';
  if (s === 'moka' || s.includes('moka') || s.includes('bialetti'))
    return 'moka';
  if (s === 'turkish' || s.includes('turkish') || s.includes('ibrik') || s.includes('cezve'))
    return 'turkish';
  if (s === 'phin' || s.includes('phin') || s.includes('vietnam'))
    return 'phin';
  if (s === 'philips5500' || s.includes('philips') || s.includes('lattego'))
    return 'philips5500';
  if (s === 'cupping' || s.includes('cupping')) return 'cupping';
  if (s === 'espresso' || s.includes('espresso')) return 'espresso';
  if (s === 'drip' || s.includes('drip') || s.includes('auto') || s.includes('moccamaster') || s.includes('batch'))
    return 'drip';
  if (s === 'cold' || s.includes('cold brew') || s.includes('toddy'))
    return 'cold';
  return 'v60';
}

export function formatMethodDisplayName(id: LegacyRecordMethodId): string {
  return METHOD_DISPLAY_BY_ID[id] ?? 'Hario V60';
}

export function normalizeTechniqueId(raw?: string | null): BrewTechniqueId {
  const s = (raw ?? '').trim().toLowerCase();
  if (
    s === 'pulse' ||
    s === 'pulse_4_6' ||
    s.includes('4:6') ||
    s.includes('4_6') ||
    s.includes('kasuya')
  ) {
    return 'pulse';
  }
  if (
    s === 'flash' ||
    s === 'flash_iced' ||
    s.includes('flash') ||
    s.includes('japanese iced')
  ) {
    return 'flash';
  }
  if (
    s === 'iceafter' ||
    s === 'iced_after' ||
    s.includes('ice after') ||
    s.includes('iced after')
  ) {
    return 'iceafter';
  }
  if (s === 'hoffmann' || s === 'hoffmann_5_pulse' || s.includes('hoffmann')) {
    return 'hoffmann';
  }
  if (
    s === 'hedrick_121' ||
    s === 'hedrick_1_2_1' ||
    s.includes('1-2-1') ||
    s.includes('hedrick')
  ) {
    return 'hedrick_121';
  }
  if (s === 'rao_two_pour' || s.includes('rao 2') || s.includes('two-pour') || s.includes('two_pour')) {
    return 'rao_two_pour';
  }
  if (s === 'osmotic_flow' || s.includes('osmotic')) return 'osmotic_flow';
  if (s === 'april_50_50' || s.includes('50/50') || s.includes('50_50') || s.includes('patrik rolf')) {
    return 'april_50_50';
  }
  if (
    s === 'gagne_zero_bypass' ||
    s.includes('zero-bypass') ||
    s.includes('zero_bypass') ||
    s.includes('gagne') ||
    s.includes('gagné')
  ) {
    return 'gagne_zero_bypass';
  }
  if (s === 'aeropress_inverted' || s.includes('inverted')) {
    return 'aeropress_inverted';
  }
  if (s === 'aeropress_prismo' || s.includes('prismo') || s.includes('flow-control')) {
    return 'aeropress_prismo';
  }
  if (s === 'espresso_turbo' || s.includes('turbo')) return 'espresso_turbo';
  if (s === 'espresso_blooming' || s.includes('blooming')) {
    return 'espresso_blooming';
  }
  return 'standard';
}

export function formatTechniqueLegacyKey(id: BrewTechniqueId): string {
  switch (id) {
    case 'pulse':
      return 'pulse_4_6';
    case 'flash':
      return 'flash_iced';
    case 'iceafter':
      return 'iced_after';
    case 'hoffmann':
      return 'hoffmann_5_pulse';
    case 'hedrick_121':
      return 'hedrick_1_2_1';
    case 'rao_two_pour':
      return 'rao_two_pour';
    case 'osmotic_flow':
      return 'osmotic_flow';
    case 'april_50_50':
      return 'april_50_50';
    case 'gagne_zero_bypass':
      return 'gagne_zero_bypass';
    case 'aeropress_inverted':
      return 'aeropress_inverted';
    case 'aeropress_prismo':
      return 'aeropress_prismo';
    case 'espresso_turbo':
      return 'espresso_turbo';
    case 'espresso_blooming':
      return 'espresso_blooming';
    default:
      return 'standard';
  }
}

export function normalizeRoastLevel(raw?: string | null): RoastLevel {
  const s = (raw ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!s || s === 'unknown' || s === 'not-sure' || s === 'unsure' || s === 'n/a')
    return 'unknown';
  if (
    s.includes('medium-dark') ||
    s.includes('dark-medium') ||
    s.includes('med-dark') ||
    s.includes('full-city+') ||
    s.includes('vienna')
  ) {
    return 'medium_dark';
  }
  if (
    s.includes('medium-light') ||
    s.includes('light-medium') ||
    s.includes('light-med') ||
    s.includes('med-light') ||
    (!s.includes('full-city') && /(?:^|-)city(?:\+)?(?=$|-roast|-)/.test(s))
  ) {
    return 'medium_light';
  }
  if (
    s.includes('light') ||
    s.includes('nordic') ||
    s.includes('cinnamon') ||
    s.includes('blonde') ||
    s.includes('filter')
  ) {
    return 'light';
  }
  if (
    s.includes('dark') ||
    s.includes('french') ||
    s.includes('italian') ||
    s.includes('espresso')
  ) {
    return 'dark';
  }
  if (s.includes('medium') || s.includes('med') || s.includes('omni') || s.includes('full-city')) {
    return 'medium';
  }
  return 'unknown';
}

export function formatRoastLevelCsv(level: RoastLevel): string {
  switch (level) {
    case 'light':
      return 'Light';
    case 'medium_light':
      return 'Medium-light';
    case 'medium':
      return 'Medium';
    case 'medium_dark':
      return 'Medium-dark';
    case 'dark':
      return 'Dark';
    default:
      return 'unknown';
  }
}

export function normalizeProcessMethod(raw?: string | null): ProcessMethod {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'unknown' || s === 'not sure' || s === 'unsure' || s === 'n/a')
    return 'unknown';
  if (s.includes('thermal') && s.includes('shock')) return 'thermal_shock';
  if (
    s.includes('co-ferment') ||
    s.includes('coferment') ||
    s.includes('infused') ||
    s.includes('koji') ||
    s.includes('aspergillus')
  )
    return 'co_ferment';
  if (s.includes('carbonic')) return 'carbonic';
  if (s.includes('anaerobic') || s.includes('yeast') || s.includes('lactic') || s.includes('ferment'))
    return 'anaerobic';
  if (s.includes('wet-hulled') || s.includes('wet hulled') || s.includes('giling basah'))
    return 'wet_hulled';
  if (s.includes('honey') || s.includes('pulped natural') || s.includes('semi-washed') || s.includes('semi washed'))
    return 'honey';
  if (s.includes('natural') || s.includes('dry process') || s.includes('unwashed'))
    return 'natural';
  if (s.includes('washed') || s.includes('wet process') || s.includes('fully washed'))
    return 'washed';
  return 'unknown';
}

export function formatProcessMethodCsv(proc: ProcessMethod): string {
  switch (proc) {
    case 'washed':
      return 'Washed';
    case 'natural':
      return 'Natural';
    case 'honey':
      return 'Honey';
    case 'anaerobic':
      return 'Anaerobic';
    case 'wet_hulled':
      return 'Wet-hulled';
    case 'carbonic':
      return 'Carbonic';
    case 'co_ferment':
      return 'Co-ferment';
    case 'thermal_shock':
      return 'Thermal shock';
    default:
      return 'unknown';
  }
}

export function normalizeElevationClass(
  raw?: string | null,
  elevationM?: number,
): ElevationClass {
  const s = (raw ?? '').trim().toLowerCase();
  if (s === 'very high' || s === 'very_high') return 'very_high';
  if (
    s === 'high' ||
    /\b(?:shb|shg|strictly\s+high\s+(?:bean|grown))\b/.test(s)
  ) {
    return 'high';
  }
  if (s === 'mid' || s === 'medium' || /\b(?:hb|hg)\b/.test(s)) return 'mid';
  if (s === 'low' || s === 'lower') return 'low';
  if (
    !s ||
    s === 'unknown' ||
    s === 'not sure' ||
    s === 'unsure' ||
    s === 'n/a'
  ) {
    if (typeof elevationM === 'number' && Number.isFinite(elevationM) && elevationM > 0) {
      return classifyElevationMeters(elevationM);
    }
    return 'unknown';
  }
  return 'unknown';
}

export function classifyElevationMeters(meters: number): ElevationClass {
  if (!Number.isFinite(meters) || meters <= 0) return 'unknown';
  if (meters >= 1900) return 'very_high';
  if (meters >= 1500) return 'high';
  if (meters >= 1100) return 'mid';
  return 'low';
}

export function formatElevationClassCsv(cls: ElevationClass): string {
  switch (cls) {
    case 'very_high':
      return 'High';
    case 'high':
      return 'High';
    case 'mid':
      return 'Mid';
    case 'low':
      return 'Lower';
    default:
      return 'unknown';
  }
}

export function normalizeSpecies(raw?: string | null): CoffeeSpecies {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'unknown') return 'unknown';
  if (s.includes('arabica') && s.includes('robusta')) return 'blend';
  if (s.includes('arabica')) return 'arabica';
  if (s.includes('robusta') || s.includes('canephora')) return 'robusta';
  if (s.includes('liberica')) return 'liberica';
  if (s.includes('excelsa')) return 'excelsa';
  if (s.includes('blend')) return 'blend';
  return 'unknown';
}

export function normalizeDecafProcess(raw?: string | null): DecafProcess {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'none' || s === 'no') return 'none';
  if (s.includes('swiss') || /\bswp\b/.test(s)) return 'swiss_water';
  if (s.includes('mountain') || /\bmwp\b/.test(s)) return 'mountain_water';
  if (s.includes('ea') || s.includes('sugar') || s.includes('ethyl acetate'))
    return 'ea_sugarcane';
  if (
    s.includes('co2') ||
    s.includes('co₂') ||
    s.includes('carbon dioxide') ||
    s.includes('supercritical')
  ) {
    return 'co2';
  }
  if (s.includes('methylene') || s.includes('mc') || s.includes('direct solvent'))
    return 'methylene_chloride';
  return 'unknown';
}

const SYMPTOM_SET = new Set<string>(ALL_DIAL_IN_SYMPTOM_IDS);

export function normalizeSymptomId(raw?: string | null): DialInSymptomId | '' {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (SYMPTOM_SET.has(s)) return s as DialInSymptomId;
  if (s.includes('sour') || s.includes('acid') || s.includes('sharp'))
    return 'sour';
  if (s.includes('astring') || s.includes('dry')) return 'astringent';
  if (s.includes('burnt') || s.includes('ash') || s.includes('char'))
    return 'burnt';
  if (s.includes('bitter') || s.includes('harsh')) return 'bitter';
  if (s.includes('thin') || s.includes('watery') || s.includes('weak'))
    return 'thin';
  if (s.includes('strong') || s.includes('heavy') || s.includes('intense'))
    return 'strong';
  if (s.includes('hollow') || s.includes('empty')) return 'hollow';
  if (s.includes('muted') || s.includes('flat') || s.includes('dull'))
    return 'muted';
  if (s.includes('muddy') || s.includes('silty') || s.includes('murky'))
    return 'muddy';
  if (s.includes('uneven') || s.includes('channel')) return 'uneven';
  if (s.includes('choke') || s.includes('stall') || s.includes('clog'))
    return 'choked';
  if (s.includes('gas') || s.includes('fresh') || s.includes('co2'))
    return 'gassy';
  if (s.includes('paper') || s.includes('cardboard')) return 'papery';
  if (s.includes('stale') || s.includes('woody') || s.includes('old'))
    return 'stale';
  if (s.includes('notforme') || s.includes('not for me')) return 'notforme';
  if (s.includes('great') || s.includes('love') || s.includes('perfect'))
    return 'great';
  return '';
}

/**
 * Normalized coffee identity key for deduplicating shelf entries across
 * history CSV and prices CSV (matches legacy `coffeeCount` calculation).
 */
export function normalizeCoffeeIdentityKey(
  roaster: string,
  coffeeName: string,
): string {
  return `${(roaster ?? '').trim().toLowerCase()}||${(coffeeName ?? '').trim().toLowerCase()}`;
}

// ---------------------------------------------------------------------------
// 3b. Diacritic- & Coffee-Synonym-Tolerant Search Normalization
// ---------------------------------------------------------------------------

const COMPOUND_EXPANSIONS: readonly [RegExp, string][] = [
  [/\bpour\s+overs?\b/g, 'pourover'],
  [/\bpourovers?\b/g, 'pour over'],
  [/\bca\s+phe\b/g, 'caphe cafe'],
  [/\bcaphe\b/g, 'ca phe cafe'],
  [/\bgeishas?\b/g, 'gesha'],
  [/\bgeshas?\b/g, 'geisha'],
  [/\bcolombia(?:ns?)?\b/g, 'columbia columbian colombian'],
  [/\bcolumbia(?:ns?)?\b/g, 'colombia colombian columbian'],
  [/\bsyphons?\b/g, 'siphon'],
  [/\bsiphons?\b/g, 'syphon'],
  [/\bco\s+ferments?\b/g, 'coferment'],
  [/\bcoferments?\b/g, 'co ferment'],
  [/\bwet\s+hulled\b/g, 'wethulled'],
  [/\bwethulled\b/g, 'wet hulled'],
  [/\bsugar\s+free\b/g, 'sugarfree'],
  [/\bsugarfree\b/g, 'sugar free'],
  [/\bhalf\s+caf\b/g, 'halfcaf'],
  [/\bhalfcaf\b/g, 'half caf'],
  [/\bcold\s+brews?\b/g, 'coldbrew'],
  [/\bcoldbrews?\b/g, 'cold brew'],
  [/\bflat\s+whites?\b/g, 'flatwhite'],
  [/\bflatwhites?\b/g, 'flat white'],
  [/\bfrench\s+press\b/g, 'frenchpress'],
  [/\bfrenchpress\b/g, 'french press'],
  [/\baero\s+press\b/g, 'aeropress'],
  [/\baeropress\b/g, 'aero press'],
];

const NON_ASCII_RE = /[\u0080-\uffff]/;
const COMPOUND_FAST_GATE_RE =
  /pour|caph|ca phe|geish|gesh|col[ou]mb|s[yi]phon|ferment|hull|sugar|half|cold|flat|french|aero/;

/**
 * Fold Unicode diacritics (NFD combining marks + stroked Latin letters like `đ/Đ`, `ø/Ø`, `ł/Ł`)
 * and normalize hyphens/punctuation to clean spaces while preserving decimal numbers (`4.5`).
 * Skips ICU `.normalize('NFD')` allocation on pure-ASCII strings for <5ms search over 200+ coffees.
 */
export function normalizeCoffeeSearchText(raw?: string | null): string {
  if (!raw) return '';
  let s = raw.toLowerCase();
  if (NON_ASCII_RE.test(s)) {
    s = s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/ø/g, 'o')
      .replace(/ł/g, 'l')
      .replace(/ß/g, 'ss')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/[’‘´]/g, '');
  }
  return s
    .replace(/['`]/g, '')
    .replace(/[-_/·•,()+&:;]+/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize a searchable text field or haystack while keeping the original folded spelling first
 * (so `startsWith` prefix ranking and mid-keystroke prefixes like `"geish"` or `"pourov"` work)
 * and appending bidirectional coffee orthographic synonyms (`Gesha <-> Geisha`, `Cà Phê -> caphe/cafe`,
 * `Pour-Over <-> pourover/pour over`, `Colombia <-> Columbia`).
 */
export function expandCoffeeSearchField(raw?: string | null): string {
  const base = normalizeCoffeeSearchText(raw);
  if (!base || !COMPOUND_FAST_GATE_RE.test(base)) return base;
  const extras: string[] = [];
  for (const [pattern, expansion] of COMPOUND_EXPANSIONS) {
    pattern.lastIndex = 0;
    if (pattern.test(base)) {
      extras.push(expansion);
    }
  }
  return extras.length > 0 ? `${base} ${extras.join(' ')}` : base;
}

// ---------------------------------------------------------------------------
// 4. Pure-TS CRC-32 (IEEE 802.3) for #PART & Legacy Snapshot Integrity
// ---------------------------------------------------------------------------

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Compute standard lowercase hex CRC-32 over UTF-8 bytes (pure TS, zero DOM). */
export function crc32Hex(input: string): string {
  const bytes = utf8ToBytes(input);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const idx = (crc ^ bytes[i]!) & 0xff;
    crc = (crc >>> 8) ^ CRC32_TABLE[idx]!;
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16);
}

/** Pure-TS UTF-8 string -> Uint8Array encoder (zero Node Buffer / DOM dependency). */
export function utf8ToBytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(out);
}

/** Pure-TS UTF-8 Uint8Array -> string decoder. */
export function bytesToUtf8(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++]!;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++]!;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      out += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f),
      );
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      const cp =
        ((b0 & 0x07) << 18) |
        ((b1 & 0x3f) << 12) |
        ((b2 & 0x3f) << 6) |
        (b3 & 0x3f);
      const offset = cp - 0x10000;
      out += String.fromCharCode(
        0xd800 + (offset >> 10),
        0xdc00 + (offset & 0x3ff),
      );
    }
  }
  return out;
}
