/**
 * Lossless Codecs for:
 *   - History CSV (111 Build-145 cols, 129 v6 cols, + arbitrary unknown future cols)
 *   - Prices CSV (17 Build-145 cols, 18 v6 cols, + arbitrary unknown future cols)
 *   - Shops CSV (26 canonical cols + arbitrary unknown future cols)
 *   - Preferences Mirror (`brew-and-cup-prefs-mirror-v1`)
 *   - Deduplicated Coffee Shelf (`history ∪ prices`)
 *
 * ZERO DATA LOSS INVARIANT:
 * Every parsed row retains `rawRow` and `rawExtra`. On serialization, untouched cells
 * emit their exact original raw string (preserving formatting like "8.50", trailing
 * whitespace, multiline bag_notes, and unknown columns), while any edited typed field
 * is cleanly written back.
 */

import type {
  CoffeeBag,
  CoolingShift,
  ImmersionEyBasis,
  LegacyRecordMethodId,
  MakeAgainChoice,
  OmniParticleCalibration,
  PriceBagRecord,
  QuickAreaRating,
  ShopDrinkRecord,
  SoundMode,
  TastingRecord,
  TastingScoreKind,
  UserGrinderCalibration,
  UserPreferences,
  VsExpectedChoice,
} from '../contracts';
import { parseCsvObjects, serializeCsv, type SerializeCsvOptions } from './csv';
import {
  canonicalizeOriginCountry,
  splitCombinedOriginAndRegion,
} from '../coffeeCatalogs';
import { findGrinderByNameOrId } from '../gear/grinders';
import {
  formatElevationClassCsv,
  formatMethodDisplayName,
  formatProcessMethodCsv,
  formatRoastLevelCsv,
  formatTechniqueLegacyKey,
  HISTORY_CANONICAL_COLUMNS,
  HISTORY_CANONICAL_SET,
  mapExperienceToLegacyLevel,
  mapLegacyLevelToExperience,
  normalizeCoffeeIdentityKey,
  normalizeDecafProcess,
  normalizeElevationClass,
  normalizeMethodId,
  normalizeProcessMethod,
  normalizeRoastLevel,
  normalizeSpecies,
  normalizeSymptomId,
  normalizeTechniqueId,
  PRICES_CANONICAL_COLUMNS,
  PRICES_CANONICAL_SET,
  SHOPS_CANONICAL_COLUMNS,
  SHOPS_CANONICAL_SET,
} from './schema';

// ---------------------------------------------------------------------------
// Shared Parse Helpers
// ---------------------------------------------------------------------------

function parseOptNum(val: string | undefined): number | undefined {
  if (val === undefined) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

function parseBoolFlag(val: string | undefined): boolean {
  const s = (val ?? '').trim().toLowerCase();
  return s === 'yes' || s === 'true' || s === '1' || s === 'y';
}

function parseListSemi(val: string | undefined): string[] {
  if (!val || !val.trim()) return [];
  return val
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseBagNotesList(val: string | undefined): string[] {
  if (!val || !val.trim()) return [];
  return val
    .split(/[,;\n/|•]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseJsonSafe(
  val: string | undefined,
): Record<string, unknown> | undefined {
  if (!val || !val.trim()) return undefined;
  try {
    const parsed = JSON.parse(val);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Keep raw cell intact in rawRow even if malformed JSON existed in an older save
  }
  return undefined;
}

function parseQuickArea(val: string | undefined): QuickAreaRating | undefined {
  const s = (val ?? '').trim().toLowerCase();
  if (s === 'good' || s === 'okay' || s === 'notgood') return s;
  return undefined;
}

function parseMakeAgain(val: string | undefined): MakeAgainChoice {
  const s = (val ?? '').trim().toLowerCase();
  if (s === 'yes' || s === 'maybe' || s === 'no') return s;
  return '';
}

function parseVsExpected(val: string | undefined): VsExpectedChoice {
  const s = (val ?? '').trim().toLowerCase();
  if (s === 'less' || s === 'same' || s === 'more') return s;
  return '';
}

function parseCoolingShift(val: string | undefined): CoolingShift {
  const s = (val ?? '').trim().toLowerCase();
  if (s === 'better' || s === 'same' || s === 'faded' || s === 'worse')
    return s;
  return '';
}

function parseScoreKind(val: string | undefined): TastingScoreKind {
  const s = (val ?? '').trim().toLowerCase();
  if (s === 'quick') return 'quick';
  if (s === 'home_1cup') return 'home_1cup';
  return 'cva_affective';
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function toWeightGrams(
  size: number | undefined,
  unit: string | undefined,
): number | undefined {
  if (size === undefined || !Number.isFinite(size) || size <= 0)
    return undefined;
  const u = (unit ?? '').trim().toLowerCase();
  if (u === 'oz' || u === 'ounces' || u === 'ounce') {
    return Math.round(size * 28.3495 * 10) / 10;
  }
  if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') {
    return Math.round(size * 453.592 * 10) / 10;
  }
  if (u === 'kg') {
    return Math.round(size * 1000 * 10) / 10;
  }
  return size;
}

/**
 * Resolve cell output: if a rawRow existed and its parsed value still matches the
 * current typed value, preserve the original raw cell verbatim; otherwise emit `formatted`.
 */
function resolveCell<T>(
  rawRow: Record<string, string> | undefined,
  col: string,
  currentValue: T,
  parseRaw: (raw: string | undefined) => T,
  formatVal: (val: T) => string,
  isEqual: (a: T, b: T) => boolean = (a, b) => a === b,
): string {
  if (rawRow && Object.prototype.hasOwnProperty.call(rawRow, col)) {
    const rawVal = rawRow[col] ?? '';
    if (isEqual(parseRaw(rawVal), currentValue)) {
      return rawVal;
    }
  }
  return formatVal(currentValue);
}

const fmtNum = (n: number | undefined): string =>
  n !== undefined && Number.isFinite(n) ? String(n) : '';
const fmtStr = (s: string | undefined): string => s ?? '';
const fmtListSemi = (arr: string[]): string => arr.join('; ');
const fmtYesEmpty = (b: boolean | undefined): string => (b ? 'yes' : '');
const fmtYesNo = (b: boolean | undefined): string =>
  b === undefined ? '' : b ? 'yes' : 'no';

// ---------------------------------------------------------------------------
// 1. History CSV Codec (111 / 129 / 129+ cols)
// ---------------------------------------------------------------------------

export interface ParsedHistoryResult {
  headers: string[];
  tastings: TastingRecord[];
  hasBom: boolean;
  lineEnding: '\r\n' | '\n';
}

export function parseHistoryCsv(csvText: string): ParsedHistoryResult {
  const { headers, records, hasBom, lineEnding } = parseCsvObjects(csvText);

  const tastings: TastingRecord[] = records.map((raw, idx) => {
    const rawExtra: Record<string, string> = {};
    for (const key of headers) {
      if (!HISTORY_CANONICAL_SET.has(key)) {
        rawExtra[key] = raw[key] ?? '';
      }
    }

    const elevationM = parseOptNum(raw['elevation_m']);
    const methodRaw = raw['brew_method'] ?? '';
    const techniqueRaw = raw['brew_technique'] ?? '';
    const symptomPrimary = normalizeSymptomId(
      raw['fix_symptom'] || raw['dial_symptom'],
    );
    const setupJson = parseJsonSafe(raw['setup_json']);
    const cvaIntensityJson = parseJsonSafe(raw['cva_intensity_json']);
    const explicitRegion =
      (raw['region'] ?? '').trim() ||
      (typeof setupJson?.['coffeeRegion'] === 'string'
        ? setupJson['coffeeRegion'].trim()
        : typeof setupJson?.['region'] === 'string'
          ? setupJson['region'].trim()
          : '');
    const inferredOriginSplit = !explicitRegion
      ? splitCombinedOriginAndRegion(raw['origin'] ?? '')
      : null;
    const padXY =
      cvaIntensityJson &&
      Array.isArray(cvaIntensityJson['pad_xy']) &&
      cvaIntensityJson['pad_xy'].length === 2
        ? ([
            Number(cvaIntensityJson['pad_xy'][0]),
            Number(cvaIntensityJson['pad_xy'][1]),
          ] as [number, number])
        : undefined;

    const blendRaw = raw['blend'] ?? '';
    const blend =
      blendRaw.trim().toLowerCase() === 'blend' ||
      blendRaw.trim().toLowerCase() === 'yes' ||
      blendRaw.trim().toLowerCase() === 'true';

    const decafRaw = raw['decaf'] ?? '';
    const decaf = parseBoolFlag(decafRaw);

    const retastedRaw = raw['cva_retasted'];
    const retasted =
      retastedRaw !== undefined && retastedRaw.trim() !== ''
        ? parseBoolFlag(retastedRaw)
        : undefined;

    const aftertasteLenRaw = (raw['aftertaste_length'] ?? '').trim().toLowerCase();
    const aftertasteLength: 'short' | 'medium' | 'long' | '' =
      aftertasteLenRaw === 'short' ||
      aftertasteLenRaw === 'medium' ||
      aftertasteLenRaw === 'long'
        ? aftertasteLenRaw
        : '';

    const parsedTdsPct = parseOptNum(raw['brew_tds_pct']);
    const rawTdsMeasuredToken = (rawExtra['__bt_tds_measured'] ?? '').trim();
    const tdsMeasured: boolean =
      rawTdsMeasuredToken === '0'
        ? false
        : rawTdsMeasuredToken === '1'
          ? true
          : typeof parsedTdsPct === 'number' &&
            Number.isFinite(parsedTdsPct) &&
            parsedTdsPct > 0;

    const record: TastingRecord = {
      id: raw['id'] || `legacy-row-${idx + 1}`,
      coffeeId: raw['coffee_id'] || `legacy-coffee-${idx + 1}`,
      schemaVersion: raw['schema_version'] || '6.0',
      savedAt: raw['saved_at'] || '',
      cuppingDate: raw['cupping_date'] || '',
      mode: raw['mode'] || 'single_cup',
      scoreKind: parseScoreKind(raw['score_kind']),
      coffee: {
        roaster: raw['roaster'] ?? '',
        coffeeName: raw['coffee_name'] ?? '',
        origin: raw['origin'] ?? '',
        region: explicitRegion || inferredOriginSplit?.region || undefined,
        process: normalizeProcessMethod(raw['process']),
        processRaw: raw['process'] ?? '',
        roastLevel: normalizeRoastLevel(raw['roast_level']),
        roastLevelRaw: raw['roast_level'] ?? '',
        elevationClass: normalizeElevationClass(
          raw['elevation_class'],
          elevationM,
        ),
        elevationClassRaw: raw['elevation_class'] ?? '',
        elevationM,
        roastDate: raw['roast_date'] || undefined,
        daysSinceRoast: parseOptNum(raw['days_since_roast']),
        varietal: raw['varietal'] || undefined,
        bagNotesRaw: raw['bag_notes'] ?? '',
        decaf,
        decafProcess: raw['decaf_process']
          ? normalizeDecafProcess(raw['decaf_process'])
          : undefined,
        blend: blendRaw.trim() ? blend : undefined,
        blendRaw,
        species: raw['species'] ? normalizeSpecies(raw['species']) : undefined,
        detailsGuessed:
          raw['details_guessed'] && raw['details_guessed'].trim() !== ''
            ? parseBoolFlag(raw['details_guessed'])
            : undefined,
        isFrozen:
          raw['is_frozen'] && raw['is_frozen'].trim() !== ''
            ? parseBoolFlag(raw['is_frozen'])
            : undefined,
        frozenDate: raw['frozen_date'] || undefined,
        freezeDaysOffset: parseOptNum(raw['freeze_days_offset']),
      },
      brew: {
        methodId: normalizeMethodId(methodRaw),
        methodRaw,
        techniqueId: normalizeTechniqueId(techniqueRaw),
        techniqueRaw,
        techniqueDetail: raw['brew_technique_detail'] || undefined,
        brewStyle: raw['brew_style'] || undefined,
        attempt: parseOptNum(raw['brew_attempt']) ?? 1,
        doseG: parseOptNum(raw['brew_dose_g']),
        waterG: parseOptNum(raw['brew_water_g']),
        ratio: parseOptNum(raw['brew_ratio']),
        ratioRecommended: parseOptNum(raw['brew_ratio_recommended']),
        tempF: parseOptNum(raw['brew_temp_f']),
        tempC: parseOptNum(raw['brew_temp_c']),
        tempRecommendedF: parseOptNum(raw['brew_temp_recommended_f']),
        grindTargetUm: parseOptNum(raw['brew_grind_target_um']),
        grindSetting: raw['brew_grind_setting'] || undefined,
        grinderType: raw['brew_grinder_type'] || undefined,
        grinderName: raw['brew_grinder_name'] || undefined,
        targetTimeS: parseOptNum(raw['brew_time_s']),
        actualTimeS: parseOptNum(raw['brew_actual_time_s']),
        outG: parseOptNum(raw['brew_out_g']),
        tdsPct: parsedTdsPct,
        tdsMeasured,
        eyPct: parseOptNum(raw['brew_ey_pct']),
        eyModelPct: parseOptNum(raw['brew_ey_model']),
        eyTotalPct: parseOptNum(raw['brew_ey_total_pct']),
        agitation: raw['brew_agitation'] || undefined,
        waterType: raw['brew_water_type'] || undefined,
        waterAlkalinityMgL: parseOptNum(raw['water_alkalinity_mgl']),
        waterHardnessMgL: parseOptNum(raw['water_hardness_mgl']),
        filter: raw['brew_filter'] || undefined,
        pourNotes: raw['brew_pour_notes'] || undefined,
        adjustmentNote: raw['brew_adjustment'] || undefined,
      },
      quick: {
        ratingStars: parseOptNum(raw['my_rating_stars']),
        makeAgain: parseMakeAgain(raw['make_again']),
        smell: parseQuickArea(raw['q_smell']),
        taste: parseQuickArea(raw['q_taste']),
        aftertaste: parseQuickArea(raw['q_aftertaste']),
        acidity: parseQuickArea(raw['q_acidity']),
        sweetness: parseQuickArea(raw['q_sweetness']),
        body: parseQuickArea(raw['q_body']),
        flavorsLiked: parseListSemi(raw['flavors_liked']),
        flavorsNotLiked: parseListSemi(raw['flavors_not_liked']),
        symptom: symptomPrimary,
        vsAcidity: parseVsExpected(raw['vs_acidity']),
        vsBody: parseVsExpected(raw['vs_body']),
        vsSweetness: parseVsExpected(raw['vs_sweetness']),
      },
      cva: {
        fragrance: parseOptNum(raw['fragrance']),
        aroma: parseOptNum(raw['aroma']),
        fragranceAroma: parseOptNum(raw['fragrance_aroma']),
        flavor: parseOptNum(raw['flavor']),
        aftertaste: parseOptNum(raw['aftertaste']),
        acidity: parseOptNum(raw['acidity']),
        sweetness: parseOptNum(raw['sweetness']),
        body: parseOptNum(raw['body']),
        balance: parseOptNum(raw['balance']),
        overall: parseOptNum(raw['overall']),
        uniformity: parseOptNum(raw['uniformity']),
        cleanCup: parseOptNum(raw['clean_cup']),
        taintCups: parseOptNum(raw['taint_cups']),
        faultCups: parseOptNum(raw['fault_cups']),
        defectDeduction: parseOptNum(raw['defect_deduction']),
        defectType: raw['defect_type'] || undefined,
        defectNotes: raw['defect_notes'] || undefined,
        totalScore: parseOptNum(raw['total_score']),
        retasted,
        firstImpressions: {
          flavor: parseOptNum(raw['first_flavor']),
          aftertaste: parseOptNum(raw['first_aftertaste']),
          acidity: parseOptNum(raw['first_acidity']),
          sweetness: parseOptNum(raw['first_sweetness']),
          body: parseOptNum(raw['first_body']),
          overall: parseOptNum(raw['first_overall']),
        },
        intensities: {
          acidity: parseOptNum(raw['acidity_intensity']),
          body: parseOptNum(raw['body_intensity']),
          sweetness: parseOptNum(raw['sweetness_intensity']),
          bitterness: parseOptNum(raw['bitterness_intensity']),
          astringency: parseOptNum(raw['astringency_intensity']),
          clarity: parseOptNum(raw['clarity_intensity']),
          fragrance:
            cvaIntensityJson && typeof cvaIntensityJson['fr'] === 'number'
              ? cvaIntensityJson['fr']
              : undefined,
          padXY,
        },
        cooling: {
          acidity: parseCoolingShift(raw['cool_acidity']),
          sweetness: parseCoolingShift(raw['cool_sweetness']),
          bitterness: parseCoolingShift(raw['cool_bitterness']),
        },
        aftertasteLength,
        flavorWords: {
          fragranceAroma: parseListSemi(raw['words_fragrance_aroma']),
          flavor: parseListSemi(raw['words_flavor']),
          aftertaste: parseListSemi(raw['words_aftertaste']),
          acidity: parseListSemi(raw['words_acidity']),
          body: parseListSemi(raw['words_body']),
        },
        sectionNotes: {
          fragranceAroma: raw['note_fragrance_aroma'] || undefined,
          aroma: raw['note_aroma'] || undefined,
          flavor: raw['note_flavor'] || undefined,
          aftertaste: raw['note_aftertaste'] || undefined,
          acidity: raw['note_acidity'] || undefined,
          sweetness: raw['note_sweetness'] || undefined,
          body: raw['note_body'] || undefined,
          balance: raw['note_balance'] || undefined,
          overall: raw['note_overall'] || undefined,
        },
        aromaVials: parseListSemi(raw['aroma_vials']),
        aromaKit: parseListSemi(raw['aroma_kit']),
      },
      dialIn: {
        symptom: normalizeSymptomId(raw['dial_symptom']),
        change: raw['dial_change'] || undefined,
        fromId: raw['dial_from_id'] || undefined,
        locked: parseBoolFlag(raw['dial_locked']),
      },
      generalNotes: raw['general_notes'] || undefined,
      setupJson,
      recipeAdaptationJson: parseJsonSafe(raw['recipe_adaptation_json']),
      cvaIntensityJson,
      rawRow: { ...raw },
      rawExtra,
    };

    return record;
  });

  return { headers, tastings, hasBom, lineEnding };
}

/**
 * Serialize TastingRecords back to CSV with 100% lossless preservation of headers,
 * untouched cells, multiline fields, and unknown extra columns.
 */
export function serializeHistoryCsv(
  tastings: readonly TastingRecord[],
  preferredHeaders?: readonly string[],
  options: SerializeCsvOptions = {},
): string {
  const headerList: string[] =
    preferredHeaders && preferredHeaders.length > 0
      ? [...preferredHeaders]
      : [...HISTORY_CANONICAL_COLUMNS];

  const headerSet = new Set(headerList);
  for (const t of tastings) {
    for (const extraKey of Object.keys(t.rawExtra)) {
      if (extraKey === '__bt_tds_measured') continue;
      if (!headerSet.has(extraKey)) {
        headerSet.add(extraKey);
        headerList.push(extraKey);
      }
    }
    const hasPositiveTds =
      typeof t.brew.tdsPct === 'number' &&
      Number.isFinite(t.brew.tdsPct) &&
      t.brew.tdsPct > 0;
    const explicitMeasuredDivergesFromImplicit =
      t.brew.tdsMeasured !== undefined &&
      Boolean(t.brew.tdsMeasured) !== hasPositiveTds;
    if (
      explicitMeasuredDivergesFromImplicit &&
      !headerSet.has('__bt_tds_measured')
    ) {
      headerSet.add('__bt_tds_measured');
      headerList.push('__bt_tds_measured');
    }
  }

  const rows: Record<string, string>[] = tastings.map((t) => {
    const raw = t.rawRow;
    const out: Record<string, string> = { ...raw, ...t.rawExtra };
    if (!headerSet.has('__bt_tds_measured')) {
      delete out['__bt_tds_measured'];
    }

    out['schema_version'] = resolveCell(raw, 'schema_version', t.schemaVersion, (v) => v || '6.0', fmtStr);
    out['id'] = resolveCell(raw, 'id', t.id, (v) => v ?? '', fmtStr);
    out['coffee_id'] = resolveCell(raw, 'coffee_id', t.coffeeId, (v) => v ?? '', fmtStr);
    out['saved_at'] = resolveCell(raw, 'saved_at', t.savedAt, (v) => v ?? '', fmtStr);
    out['cupping_date'] = resolveCell(raw, 'cupping_date', t.cuppingDate, (v) => v ?? '', fmtStr);
    out['mode'] = resolveCell(raw, 'mode', t.mode, (v) => v || 'single_cup', fmtStr);
    out['score_kind'] = resolveCell(raw, 'score_kind', t.scoreKind, parseScoreKind, fmtStr);

    // Coffee fields
    out['roaster'] = resolveCell(raw, 'roaster', t.coffee.roaster, (v) => v ?? '', fmtStr);
    out['coffee_name'] = resolveCell(raw, 'coffee_name', t.coffee.coffeeName, (v) => v ?? '', fmtStr);
    out['origin'] = resolveCell(raw, 'origin', t.coffee.origin, (v) => v ?? '', fmtStr);
    out['process'] = resolveCell(raw, 'process', t.coffee.process, normalizeProcessMethod, (v) => t.coffee.processRaw || formatProcessMethodCsv(v));
    out['roast_level'] = resolveCell(raw, 'roast_level', t.coffee.roastLevel, normalizeRoastLevel, (v) => t.coffee.roastLevelRaw || formatRoastLevelCsv(v));
    out['elevation_class'] = resolveCell(
      raw,
      'elevation_class',
      t.coffee.elevationClass,
      (v) => normalizeElevationClass(v, t.coffee.elevationM),
      (v) => t.coffee.elevationClassRaw || formatElevationClassCsv(v),
    );
    out['elevation_m'] = resolveCell(raw, 'elevation_m', t.coffee.elevationM, parseOptNum, fmtNum);
    out['roast_date'] = resolveCell(raw, 'roast_date', t.coffee.roastDate, (v) => v || undefined, fmtStr);
    out['days_since_roast'] = resolveCell(raw, 'days_since_roast', t.coffee.daysSinceRoast, parseOptNum, fmtNum);
    out['varietal'] = resolveCell(raw, 'varietal', t.coffee.varietal, (v) => v || undefined, fmtStr);
    out['bag_notes'] = resolveCell(raw, 'bag_notes', t.coffee.bagNotesRaw ?? '', (v) => v ?? '', fmtStr);
    out['decaf'] = resolveCell(raw, 'decaf', t.coffee.decaf, parseBoolFlag, fmtYesEmpty);
    out['decaf_process'] = resolveCell(
      raw,
      'decaf_process',
      t.coffee.decafProcess,
      (v) => (v ? normalizeDecafProcess(v) : undefined),
      (v) => (v && v !== 'none' ? v : ''),
    );
    out['blend'] = resolveCell(
      raw,
      'blend',
      t.coffee.blend,
      (v) =>
        v && v.trim()
          ? v.trim().toLowerCase() === 'blend' || parseBoolFlag(v)
          : undefined,
      (v) =>
        v === undefined ? '' : t.coffee.blendRaw || (v ? 'Blend' : 'Single origin'),
    );
    out['species'] = resolveCell(
      raw,
      'species',
      t.coffee.species,
      (v) => (v ? normalizeSpecies(v) : undefined),
      fmtStr,
    );
    out['details_guessed'] = resolveCell(
      raw,
      'details_guessed',
      t.coffee.detailsGuessed,
      (v) => (v && v.trim() ? parseBoolFlag(v) : undefined),
      fmtYesEmpty,
    );
    out['is_frozen'] = resolveCell(
      raw,
      'is_frozen',
      t.coffee.isFrozen,
      (v) => (v && v.trim() ? parseBoolFlag(v) : undefined),
      fmtYesEmpty,
    );
    out['frozen_date'] = resolveCell(raw, 'frozen_date', t.coffee.frozenDate, (v) => v || undefined, fmtStr);
    out['freeze_days_offset'] = resolveCell(raw, 'freeze_days_offset', t.coffee.freezeDaysOffset, parseOptNum, fmtNum);

    // Brew fields
    out['brew_method'] = resolveCell(
      raw,
      'brew_method',
      t.brew.methodId,
      normalizeMethodId,
      (v) => t.brew.methodRaw || formatMethodDisplayName(v),
    );
    out['brew_attempt'] = resolveCell(raw, 'brew_attempt', t.brew.attempt, (v) => parseOptNum(v) ?? 1, fmtNum);
    out['brew_dose_g'] = resolveCell(raw, 'brew_dose_g', t.brew.doseG, parseOptNum, fmtNum);
    out['brew_water_g'] = resolveCell(raw, 'brew_water_g', t.brew.waterG, parseOptNum, fmtNum);
    out['brew_ratio'] = resolveCell(raw, 'brew_ratio', t.brew.ratio, parseOptNum, fmtNum);
    out['brew_ratio_recommended'] = resolveCell(raw, 'brew_ratio_recommended', t.brew.ratioRecommended, parseOptNum, fmtNum);
    out['brew_temp_f'] = resolveCell(raw, 'brew_temp_f', t.brew.tempF, parseOptNum, fmtNum);
    out['brew_temp_c'] = resolveCell(raw, 'brew_temp_c', t.brew.tempC, parseOptNum, fmtNum);
    out['brew_temp_recommended_f'] = resolveCell(raw, 'brew_temp_recommended_f', t.brew.tempRecommendedF, parseOptNum, fmtNum);
    out['brew_grind_target_um'] = resolveCell(raw, 'brew_grind_target_um', t.brew.grindTargetUm, parseOptNum, fmtNum);
    out['brew_grind_setting'] = resolveCell(raw, 'brew_grind_setting', t.brew.grindSetting, (v) => v || undefined, fmtStr);
    out['brew_time_s'] = resolveCell(raw, 'brew_time_s', t.brew.targetTimeS, parseOptNum, fmtNum);
    out['brew_actual_time_s'] = resolveCell(raw, 'brew_actual_time_s', t.brew.actualTimeS, parseOptNum, fmtNum);
    out['brew_adjustment'] = resolveCell(raw, 'brew_adjustment', t.brew.adjustmentNote, (v) => v || undefined, fmtStr);
    out['brew_agitation'] = resolveCell(raw, 'brew_agitation', t.brew.agitation, (v) => v || undefined, fmtStr);
    out['brew_water_type'] = resolveCell(raw, 'brew_water_type', t.brew.waterType, (v) => v || undefined, fmtStr);
    out['water_alkalinity_mgl'] = resolveCell(raw, 'water_alkalinity_mgl', t.brew.waterAlkalinityMgL, parseOptNum, fmtNum);
    out['water_hardness_mgl'] = resolveCell(raw, 'water_hardness_mgl', t.brew.waterHardnessMgL, parseOptNum, fmtNum);
    out['brew_filter'] = resolveCell(raw, 'brew_filter', t.brew.filter, (v) => v || undefined, fmtStr);
    out['brew_grinder_type'] = resolveCell(raw, 'brew_grinder_type', t.brew.grinderType, (v) => v || undefined, fmtStr);
    out['brew_grinder_name'] = resolveCell(raw, 'brew_grinder_name', t.brew.grinderName, (v) => v || undefined, fmtStr);
    out['brew_pour_notes'] = resolveCell(raw, 'brew_pour_notes', t.brew.pourNotes, (v) => v || undefined, fmtStr);
    out['brew_out_g'] = resolveCell(raw, 'brew_out_g', t.brew.outG, parseOptNum, fmtNum);
    out['brew_tds_pct'] = resolveCell(raw, 'brew_tds_pct', t.brew.tdsPct, parseOptNum, fmtNum);
    if (headerSet.has('__bt_tds_measured')) {
      const hasPositiveTds =
        typeof t.brew.tdsPct === 'number' &&
        Number.isFinite(t.brew.tdsPct) &&
        t.brew.tdsPct > 0;
      const effectiveMeasured =
        t.brew.tdsMeasured !== undefined
          ? Boolean(t.brew.tdsMeasured)
          : hasPositiveTds;
      out['__bt_tds_measured'] = effectiveMeasured ? '1' : '0';
    }
    out['brew_ey_pct'] = resolveCell(raw, 'brew_ey_pct', t.brew.eyPct, parseOptNum, fmtNum);
    out['brew_ey_model'] = resolveCell(raw, 'brew_ey_model', t.brew.eyModelPct, parseOptNum, fmtNum);
    out['brew_ey_total_pct'] = resolveCell(raw, 'brew_ey_total_pct', t.brew.eyTotalPct, parseOptNum, fmtNum);
    out['brew_technique'] = resolveCell(
      raw,
      'brew_technique',
      t.brew.techniqueId,
      normalizeTechniqueId,
      (v) => t.brew.techniqueRaw || formatTechniqueLegacyKey(v),
    );
    out['brew_technique_detail'] = resolveCell(raw, 'brew_technique_detail', t.brew.techniqueDetail, (v) => v || undefined, fmtStr);
    out['brew_style'] = resolveCell(raw, 'brew_style', t.brew.brewStyle, (v) => v || undefined, fmtStr);

    // Quick Taste
    out['my_rating_stars'] = resolveCell(raw, 'my_rating_stars', t.quick.ratingStars, parseOptNum, fmtNum);
    out['make_again'] = resolveCell(raw, 'make_again', t.quick.makeAgain ?? '', parseMakeAgain, fmtStr);
    out['q_smell'] = resolveCell(raw, 'q_smell', t.quick.smell, parseQuickArea, fmtStr);
    out['q_taste'] = resolveCell(raw, 'q_taste', t.quick.taste, parseQuickArea, fmtStr);
    out['q_aftertaste'] = resolveCell(raw, 'q_aftertaste', t.quick.aftertaste, parseQuickArea, fmtStr);
    out['q_acidity'] = resolveCell(raw, 'q_acidity', t.quick.acidity, parseQuickArea, fmtStr);
    out['q_sweetness'] = resolveCell(raw, 'q_sweetness', t.quick.sweetness, parseQuickArea, fmtStr);
    out['q_body'] = resolveCell(raw, 'q_body', t.quick.body, parseQuickArea, fmtStr);
    out['flavors_liked'] = resolveCell(raw, 'flavors_liked', t.quick.flavorsLiked, parseListSemi, fmtListSemi, arraysEqual);
    out['flavors_not_liked'] = resolveCell(raw, 'flavors_not_liked', t.quick.flavorsNotLiked, parseListSemi, fmtListSemi, arraysEqual);
    out['fix_symptom'] = resolveCell(
      raw,
      'fix_symptom',
      t.quick.symptom ?? '',
      (v) => normalizeSymptomId(v || raw?.['dial_symptom']),
      fmtStr,
    );
    out['vs_acidity'] = resolveCell(raw, 'vs_acidity', t.quick.vsAcidity ?? '', parseVsExpected, fmtStr);
    out['vs_body'] = resolveCell(raw, 'vs_body', t.quick.vsBody ?? '', parseVsExpected, fmtStr);
    out['vs_sweetness'] = resolveCell(raw, 'vs_sweetness', t.quick.vsSweetness ?? '', parseVsExpected, fmtStr);

    // Dial-In
    out['dial_symptom'] = resolveCell(raw, 'dial_symptom', t.dialIn.symptom ?? '', normalizeSymptomId, fmtStr);
    out['dial_change'] = resolveCell(raw, 'dial_change', t.dialIn.change, (v) => v || undefined, fmtStr);
    out['dial_from_id'] = resolveCell(raw, 'dial_from_id', t.dialIn.fromId, (v) => v || undefined, fmtStr);
    out['dial_locked'] = resolveCell(raw, 'dial_locked', t.dialIn.locked, parseBoolFlag, fmtYesEmpty);

    // CVA / SCA Scores
    out['fragrance_aroma'] = resolveCell(raw, 'fragrance_aroma', t.cva.fragranceAroma, parseOptNum, fmtNum);
    out['fragrance'] = resolveCell(raw, 'fragrance', t.cva.fragrance, parseOptNum, fmtNum);
    out['aroma'] = resolveCell(raw, 'aroma', t.cva.aroma, parseOptNum, fmtNum);
    out['flavor'] = resolveCell(raw, 'flavor', t.cva.flavor, parseOptNum, fmtNum);
    out['aftertaste'] = resolveCell(raw, 'aftertaste', t.cva.aftertaste, parseOptNum, fmtNum);
    out['acidity'] = resolveCell(raw, 'acidity', t.cva.acidity, parseOptNum, fmtNum);
    out['body'] = resolveCell(raw, 'body', t.cva.body, parseOptNum, fmtNum);
    out['balance'] = resolveCell(raw, 'balance', t.cva.balance, parseOptNum, fmtNum);
    out['overall'] = resolveCell(raw, 'overall', t.cva.overall, parseOptNum, fmtNum);
    out['uniformity'] = resolveCell(raw, 'uniformity', t.cva.uniformity, parseOptNum, fmtNum);
    out['clean_cup'] = resolveCell(raw, 'clean_cup', t.cva.cleanCup, parseOptNum, fmtNum);
    out['sweetness'] = resolveCell(raw, 'sweetness', t.cva.sweetness, parseOptNum, fmtNum);
    out['taint_cups'] = resolveCell(raw, 'taint_cups', t.cva.taintCups, parseOptNum, fmtNum);
    out['fault_cups'] = resolveCell(raw, 'fault_cups', t.cva.faultCups, parseOptNum, fmtNum);
    out['defect_deduction'] = resolveCell(raw, 'defect_deduction', t.cva.defectDeduction, parseOptNum, fmtNum);
    out['defect_type'] = resolveCell(raw, 'defect_type', t.cva.defectType, (v) => v || undefined, fmtStr);
    out['defect_notes'] = resolveCell(raw, 'defect_notes', t.cva.defectNotes, (v) => v || undefined, fmtStr);
    out['total_score'] = resolveCell(raw, 'total_score', t.cva.totalScore, parseOptNum, fmtNum);
    out['cva_retasted'] = resolveCell(
      raw,
      'cva_retasted',
      t.cva.retasted,
      (v) => (v && v.trim() ? parseBoolFlag(v) : undefined),
      fmtYesNo,
    );

    // Intensities
    out['acidity_intensity'] = resolveCell(raw, 'acidity_intensity', t.cva.intensities?.acidity, parseOptNum, fmtNum);
    out['body_intensity'] = resolveCell(raw, 'body_intensity', t.cva.intensities?.body, parseOptNum, fmtNum);
    out['sweetness_intensity'] = resolveCell(raw, 'sweetness_intensity', t.cva.intensities?.sweetness, parseOptNum, fmtNum);
    out['bitterness_intensity'] = resolveCell(raw, 'bitterness_intensity', t.cva.intensities?.bitterness, parseOptNum, fmtNum);
    out['astringency_intensity'] = resolveCell(raw, 'astringency_intensity', t.cva.intensities?.astringency, parseOptNum, fmtNum);
    out['clarity_intensity'] = resolveCell(raw, 'clarity_intensity', t.cva.intensities?.clarity, parseOptNum, fmtNum);

    // First impressions & cooling
    out['first_flavor'] = resolveCell(raw, 'first_flavor', t.cva.firstImpressions?.flavor, parseOptNum, fmtNum);
    out['first_aftertaste'] = resolveCell(raw, 'first_aftertaste', t.cva.firstImpressions?.aftertaste, parseOptNum, fmtNum);
    out['first_acidity'] = resolveCell(raw, 'first_acidity', t.cva.firstImpressions?.acidity, parseOptNum, fmtNum);
    out['first_sweetness'] = resolveCell(raw, 'first_sweetness', t.cva.firstImpressions?.sweetness, parseOptNum, fmtNum);
    out['first_body'] = resolveCell(raw, 'first_body', t.cva.firstImpressions?.body, parseOptNum, fmtNum);
    out['first_overall'] = resolveCell(raw, 'first_overall', t.cva.firstImpressions?.overall, parseOptNum, fmtNum);
    out['cool_acidity'] = resolveCell(raw, 'cool_acidity', t.cva.cooling?.acidity ?? '', parseCoolingShift, fmtStr);
    out['cool_sweetness'] = resolveCell(raw, 'cool_sweetness', t.cva.cooling?.sweetness ?? '', parseCoolingShift, fmtStr);
    out['cool_bitterness'] = resolveCell(raw, 'cool_bitterness', t.cva.cooling?.bitterness ?? '', parseCoolingShift, fmtStr);
    out['aftertaste_length'] = resolveCell(raw, 'aftertaste_length', t.cva.aftertasteLength ?? '', (v) => (v ?? '').trim().toLowerCase(), fmtStr);

    // Words & Notes
    out['words_fragrance_aroma'] = resolveCell(raw, 'words_fragrance_aroma', t.cva.flavorWords.fragranceAroma, parseListSemi, fmtListSemi, arraysEqual);
    out['words_flavor'] = resolveCell(raw, 'words_flavor', t.cva.flavorWords.flavor, parseListSemi, fmtListSemi, arraysEqual);
    out['words_aftertaste'] = resolveCell(raw, 'words_aftertaste', t.cva.flavorWords.aftertaste, parseListSemi, fmtListSemi, arraysEqual);
    out['words_acidity'] = resolveCell(raw, 'words_acidity', t.cva.flavorWords.acidity, parseListSemi, fmtListSemi, arraysEqual);
    out['words_body'] = resolveCell(raw, 'words_body', t.cva.flavorWords.body, parseListSemi, fmtListSemi, arraysEqual);
    out['aroma_vials'] = resolveCell(raw, 'aroma_vials', t.cva.aromaVials, parseListSemi, fmtListSemi, arraysEqual);
    out['aroma_kit'] = resolveCell(raw, 'aroma_kit', t.cva.aromaKit, parseListSemi, fmtListSemi, arraysEqual);

    out['note_fragrance_aroma'] = resolveCell(raw, 'note_fragrance_aroma', t.cva.sectionNotes.fragranceAroma, (v) => v || undefined, fmtStr);
    out['note_aroma'] = resolveCell(raw, 'note_aroma', t.cva.sectionNotes.aroma, (v) => v || undefined, fmtStr);
    out['note_flavor'] = resolveCell(raw, 'note_flavor', t.cva.sectionNotes.flavor, (v) => v || undefined, fmtStr);
    out['note_aftertaste'] = resolveCell(raw, 'note_aftertaste', t.cva.sectionNotes.aftertaste, (v) => v || undefined, fmtStr);
    out['note_acidity'] = resolveCell(raw, 'note_acidity', t.cva.sectionNotes.acidity, (v) => v || undefined, fmtStr);
    out['note_sweetness'] = resolveCell(raw, 'note_sweetness', t.cva.sectionNotes.sweetness, (v) => v || undefined, fmtStr);
    out['note_body'] = resolveCell(raw, 'note_body', t.cva.sectionNotes.body, (v) => v || undefined, fmtStr);
    out['note_balance'] = resolveCell(raw, 'note_balance', t.cva.sectionNotes.balance, (v) => v || undefined, fmtStr);
    out['note_overall'] = resolveCell(raw, 'note_overall', t.cva.sectionNotes.overall, (v) => v || undefined, fmtStr);
    out['general_notes'] = resolveCell(raw, 'general_notes', t.generalNotes, (v) => v || undefined, fmtStr);

    // JSON columns (preserve exact raw string unless changed; sync edited region losslessly via setup_json)
    const rawSetupForRegion = raw ? parseJsonSafe(raw['setup_json']) : undefined;
    const baselineExplicitRegion = raw
      ? (raw['region'] ?? '').trim() ||
        (typeof rawSetupForRegion?.['coffeeRegion'] === 'string'
          ? rawSetupForRegion['coffeeRegion'].trim()
          : typeof rawSetupForRegion?.['region'] === 'string'
            ? rawSetupForRegion['region'].trim()
            : '')
      : '';
    const baselineRegion =
      baselineExplicitRegion ||
      (raw ? splitCombinedOriginAndRegion(raw['origin'] ?? '')?.region ?? '' : '');
    const currentRegion = (t.coffee.region ?? '').trim();
    let effectiveSetupJson = t.setupJson;
    if (currentRegion !== baselineRegion) {
      if (currentRegion) {
        effectiveSetupJson = {
          ...t.setupJson,
          coffeeRegion: currentRegion,
        };
      } else if (
        t.setupJson &&
        ('coffeeRegion' in t.setupJson || 'region' in t.setupJson)
      ) {
        const copy = { ...t.setupJson };
        delete copy['coffeeRegion'];
        delete copy['region'];
        effectiveSetupJson = Object.keys(copy).length > 0 ? copy : undefined;
      }
    }
    if (headerSet.has('region')) {
      out['region'] = resolveCell(
        raw,
        'region',
        t.coffee.region,
        (v) => v || undefined,
        fmtStr,
      );
    }

    const jsonEq = (
      a: Record<string, unknown> | undefined,
      b: Record<string, unknown> | undefined,
    ) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    out['setup_json'] = resolveCell(raw, 'setup_json', effectiveSetupJson, parseJsonSafe, (v) => (v ? JSON.stringify(v) : ''), jsonEq);
    out['recipe_adaptation_json'] = resolveCell(raw, 'recipe_adaptation_json', t.recipeAdaptationJson, parseJsonSafe, (v) => (v ? JSON.stringify(v) : ''), jsonEq);
    out['cva_intensity_json'] = resolveCell(raw, 'cva_intensity_json', t.cvaIntensityJson, parseJsonSafe, (v) => (v ? JSON.stringify(v) : ''), jsonEq);

    return out;
  });

  return serializeCsv(headerList, rows, {
    bom: options.bom ?? true,
    lineEnding: options.lineEnding ?? '\r\n',
    trailingNewline: options.trailingNewline ?? false,
  });
}

// ---------------------------------------------------------------------------
// 2. Prices CSV Codec (17 / 18+ cols)
// ---------------------------------------------------------------------------

export interface ParsedPricesResult {
  headers: string[];
  priceBags: PriceBagRecord[];
  hasBom: boolean;
  lineEnding: '\r\n' | '\n';
}

export function parsePricesCsv(csvText: string): ParsedPricesResult {
  const { headers, records, hasBom, lineEnding } = parseCsvObjects(csvText);

  const priceBags: PriceBagRecord[] = records.map((raw) => {
    const rawExtra: Record<string, string> = {};
    for (const key of headers) {
      if (!PRICES_CANONICAL_SET.has(key)) {
        rawExtra[key] = raw[key] ?? '';
      }
    }
    return {
      coffee: raw['coffee'] ?? '',
      roaster: raw['roaster'] ?? '',
      currency: raw['currency'] ?? '$',
      bagPrice: parseOptNum(raw['bag price']),
      bagSize: parseOptNum(raw['bag size']),
      sizeUnit: raw['size unit'] ?? '',
      doseG: parseOptNum(raw['dose (g)']),
      costPerCup: parseOptNum(raw['cost per cup']),
      cupsPerDay: parseOptNum(raw['cups per day']),
      costPerMonth: parseOptNum(raw['cost per month']),
      date: raw['date'] ?? '',
      kind: raw['kind'] ?? 'bag',
      roastDate: raw['roast date'] ?? '',
      finished: parseBoolFlag(raw['finished']),
      finishedRaw: raw['finished'] ?? '',
      city: raw['city'] ?? '',
      state: raw['state'] ?? '',
      roastLevel: raw['roast level'] ?? '',
      remainingG: parseOptNum(raw['rem_g']),
      rawRow: { ...raw },
      rawExtra,
    };
  });

  return { headers, priceBags, hasBom, lineEnding };
}

export function serializePricesCsv(
  bags: readonly PriceBagRecord[],
  preferredHeaders?: readonly string[],
  options: SerializeCsvOptions = {},
): string {
  const headerList: string[] =
    preferredHeaders && preferredHeaders.length > 0
      ? [...preferredHeaders]
      : [...PRICES_CANONICAL_COLUMNS];
  const headerSet = new Set(headerList);
  for (const b of bags) {
    for (const k of Object.keys(b.rawExtra)) {
      if (!headerSet.has(k)) {
        headerSet.add(k);
        headerList.push(k);
      }
    }
  }

  const rows: Record<string, string>[] = bags.map((b) => {
    const raw = b.rawRow;
    const out: Record<string, string> = { ...raw, ...b.rawExtra };
    out['coffee'] = resolveCell(raw, 'coffee', b.coffee, (v) => v ?? '', fmtStr);
    out['roaster'] = resolveCell(raw, 'roaster', b.roaster, (v) => v ?? '', fmtStr);
    out['currency'] = resolveCell(raw, 'currency', b.currency, (v) => v ?? '$', fmtStr);
    out['bag price'] = resolveCell(raw, 'bag price', b.bagPrice, parseOptNum, fmtNum);
    out['bag size'] = resolveCell(raw, 'bag size', b.bagSize, parseOptNum, fmtNum);
    out['size unit'] = resolveCell(raw, 'size unit', b.sizeUnit, (v) => v ?? '', fmtStr);
    out['dose (g)'] = resolveCell(raw, 'dose (g)', b.doseG, parseOptNum, fmtNum);
    out['cost per cup'] = resolveCell(raw, 'cost per cup', b.costPerCup, parseOptNum, fmtNum);
    out['cups per day'] = resolveCell(raw, 'cups per day', b.cupsPerDay, parseOptNum, fmtNum);
    out['cost per month'] = resolveCell(raw, 'cost per month', b.costPerMonth, parseOptNum, fmtNum);
    out['date'] = resolveCell(raw, 'date', b.date, (v) => v ?? '', fmtStr);
    out['kind'] = resolveCell(raw, 'kind', b.kind, (v) => v ?? 'bag', fmtStr);
    out['roast date'] = resolveCell(raw, 'roast date', b.roastDate, (v) => v ?? '', fmtStr);
    out['finished'] = resolveCell(raw, 'finished', b.finished, parseBoolFlag, (v) => (v ? 'yes' : ''));
    out['city'] = resolveCell(raw, 'city', b.city, (v) => v ?? '', fmtStr);
    out['state'] = resolveCell(raw, 'state', b.state, (v) => v ?? '', fmtStr);
    out['roast level'] = resolveCell(raw, 'roast level', b.roastLevel, (v) => v ?? '', fmtStr);
    out['rem_g'] = resolveCell(raw, 'rem_g', b.remainingG, parseOptNum, fmtNum);
    return out;
  });

  return serializeCsv(headerList, rows, {
    bom: options.bom ?? true,
    lineEnding: options.lineEnding ?? '\r\n',
    trailingNewline: options.trailingNewline ?? false,
  });
}

// ---------------------------------------------------------------------------
// 3. Shops CSV Codec (26+ cols)
// ---------------------------------------------------------------------------

export interface ParsedShopsResult {
  headers: string[];
  shopDrinks: ShopDrinkRecord[];
  hasBom: boolean;
  lineEnding: '\r\n' | '\n';
}

export function parseShopsCsv(csvText: string): ParsedShopsResult {
  const { headers, records, hasBom, lineEnding } = parseCsvObjects(csvText);

  const shopDrinks: ShopDrinkRecord[] = records.map((raw) => {
    const rawExtra: Record<string, string> = {};
    for (const key of headers) {
      if (!SHOPS_CANONICAL_SET.has(key)) {
        rawExtra[key] = raw[key] ?? '';
      }
    }
    return {
      row: raw['row'] ?? '',
      date: raw['date'] ?? '',
      shop: raw['shop'] ?? '',
      city: raw['city'] ?? '',
      region: raw['region'] ?? '',
      country: raw['country'] ?? '',
      drink: raw['drink'] ?? '',
      menuName: raw['menu name'] ?? '',
      hotOrIced: raw['hot or iced'] ?? '',
      size: raw['size'] ?? '',
      amount: raw['amount'] ?? '',
      unit: raw['unit'] ?? '',
      currency: raw['currency'] ?? '',
      price: parseOptNum(raw['price']),
      overall: raw['overall'] ?? '',
      beans: raw['beans'] ?? '',
      orderAgain: raw['order again'] ?? '',
      worthThePrice: raw['worth the price'] ?? '',
      favorite: raw['favorite'] ?? '',
      notes: raw['notes'] ?? '',
      milk: raw['milk'] ?? '',
      extraShots: raw['extra shots'] ?? '',
      flavor: raw['flavor'] ?? '',
      howOrdered: raw['how ordered'] ?? '',
      strength: raw['strength'] ?? '',
      sweetness: raw['sweetness'] ?? '',
      rawRow: { ...raw },
      rawExtra,
    };
  });

  return { headers, shopDrinks, hasBom, lineEnding };
}

export function serializeShopsCsv(
  drinks: readonly ShopDrinkRecord[],
  preferredHeaders?: readonly string[],
  options: SerializeCsvOptions = {},
): string {
  const headerList: string[] =
    preferredHeaders && preferredHeaders.length > 0
      ? [...preferredHeaders]
      : [...SHOPS_CANONICAL_COLUMNS];
  const headerSet = new Set(headerList);
  for (const d of drinks) {
    for (const k of Object.keys(d.rawExtra)) {
      if (!headerSet.has(k)) {
        headerSet.add(k);
        headerList.push(k);
      }
    }
  }

  const rows: Record<string, string>[] = drinks.map((d) => {
    const raw = d.rawRow;
    const out: Record<string, string> = { ...raw, ...d.rawExtra };
    out['row'] = resolveCell(raw, 'row', d.row, (v) => v ?? '', fmtStr);
    out['date'] = resolveCell(raw, 'date', d.date, (v) => v ?? '', fmtStr);
    out['shop'] = resolveCell(raw, 'shop', d.shop, (v) => v ?? '', fmtStr);
    out['city'] = resolveCell(raw, 'city', d.city, (v) => v ?? '', fmtStr);
    out['region'] = resolveCell(raw, 'region', d.region, (v) => v ?? '', fmtStr);
    out['country'] = resolveCell(raw, 'country', d.country, (v) => v ?? '', fmtStr);
    out['drink'] = resolveCell(raw, 'drink', d.drink, (v) => v ?? '', fmtStr);
    out['menu name'] = resolveCell(raw, 'menu name', d.menuName, (v) => v ?? '', fmtStr);
    out['hot or iced'] = resolveCell(raw, 'hot or iced', d.hotOrIced, (v) => v ?? '', fmtStr);
    out['size'] = resolveCell(raw, 'size', d.size, (v) => v ?? '', fmtStr);
    out['amount'] = resolveCell(raw, 'amount', d.amount, (v) => v ?? '', fmtStr);
    out['unit'] = resolveCell(raw, 'unit', d.unit, (v) => v ?? '', fmtStr);
    out['currency'] = resolveCell(raw, 'currency', d.currency, (v) => v ?? '', fmtStr);
    out['price'] = resolveCell(raw, 'price', d.price, parseOptNum, fmtNum);
    out['overall'] = resolveCell(raw, 'overall', d.overall, (v) => v ?? '', fmtStr);
    out['beans'] = resolveCell(raw, 'beans', d.beans, (v) => v ?? '', fmtStr);
    out['order again'] = resolveCell(raw, 'order again', d.orderAgain, (v) => v ?? '', fmtStr);
    out['worth the price'] = resolveCell(raw, 'worth the price', d.worthThePrice, (v) => v ?? '', fmtStr);
    out['favorite'] = resolveCell(raw, 'favorite', d.favorite, (v) => v ?? '', fmtStr);
    out['notes'] = resolveCell(raw, 'notes', d.notes, (v) => v ?? '', fmtStr);
    out['milk'] = resolveCell(raw, 'milk', d.milk, (v) => v ?? '', fmtStr);
    out['extra shots'] = resolveCell(raw, 'extra shots', d.extraShots, (v) => v ?? '', fmtStr);
    out['flavor'] = resolveCell(raw, 'flavor', d.flavor, (v) => v ?? '', fmtStr);
    out['how ordered'] = resolveCell(raw, 'how ordered', d.howOrdered, (v) => v ?? '', fmtStr);
    out['strength'] = resolveCell(raw, 'strength', d.strength, (v) => v ?? '', fmtStr);
    out['sweetness'] = resolveCell(raw, 'sweetness', d.sweetness, (v) => v ?? '', fmtStr);
    return out;
  });

  return serializeCsv(headerList, rows, {
    bom: options.bom ?? true,
    lineEnding: options.lineEnding ?? '\r\n',
    trailingNewline: options.trailingNewline ?? false,
  });
}

// ---------------------------------------------------------------------------
// 4. Preferences Mirror Codec (`brew-and-cup-prefs-mirror-v1`)
// ---------------------------------------------------------------------------

export function createDefaultPreferences(): UserPreferences {
  return {
    experienceLevel: 'newbie',
    legacyLevel: 'new',
    waterUnit: 'g',
    coffeeUnit: 'g',
    tempUnit: 'F',
    elevUnit: 'ft',
    sound: 'voice',
    timerAudioMode: 'voice',
    coach: 'guide',
    theme: 'light',
    immersionBasis: 'liang',
    gear: {
      grinderKey: 'comandante-c40',
      grinderName: 'Comandante C40 MK4',
      grinderType: 'burr',
      waterProfileKey: 'sca_ideal',
      altitudeFt: 0,
      ownedBrewers: ['v60', 'aeropress', 'press'],
      brewerMaterial: 'plastic',
      preheat: 'boiling_rinse',
    },
    calibrations: {},
    rawPrefs: {},
  };
}

export function parsePrefsMirror(
  rawInput: string | Record<string, unknown> | null | undefined,
): UserPreferences {
  const defaults = createDefaultPreferences();
  if (!rawInput) return defaults;

  let obj: Record<string, unknown> | undefined;
  if (typeof rawInput === 'string') {
    obj = parseJsonSafe(rawInput);
  } else if (typeof rawInput === 'object') {
    obj = rawInput;
  }
  if (!obj) return defaults;

  const gearRaw =
    obj['gear'] && typeof obj['gear'] === 'object'
      ? (obj['gear'] as Record<string, unknown>)
      : {};

  const ownedRaw = Array.isArray(obj['ownedBrewers'])
    ? obj['ownedBrewers']
    : Array.isArray(gearRaw['ownedBrewers'])
      ? gearRaw['ownedBrewers']
      : defaults.gear.ownedBrewers;

  const ownedBrewers: LegacyRecordMethodId[] = (ownedRaw as unknown[])
    .map((x) => normalizeMethodId(String(x)))
    .filter((v, i, arr) => arr.indexOf(v) === i);

  const rawCalib =
    obj['calib'] && typeof obj['calib'] === 'object'
      ? (obj['calib'] as Record<string, unknown>)
      : {};

  const calibrations: Record<string, UserGrinderCalibration> = {};
  for (const [k, v] of Object.entries(rawCalib)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      calibrations[k] = { grinderId: k, offsetSteps: v };
    } else if (v && typeof v === 'object') {
      const vo = v as Record<string, unknown>;
      calibrations[k] = {
        grinderId: k,
        offsetSteps: typeof vo['offsetSteps'] === 'number' ? vo['offsetSteps'] : 0,
        offsetUm: typeof vo['offsetUm'] === 'number' ? vo['offsetUm'] : undefined,
        scaleFactor:
          typeof vo['scaleFactor'] === 'number' ? vo['scaleFactor'] : undefined,
      };
    }
  }

  const levelStr =
    typeof obj['level'] === 'string' ? obj['level'] : defaults.legacyLevel;
  const experienceLevel = mapLegacyLevelToExperience(levelStr);
  const legacyLevel = mapExperienceToLegacyLevel(experienceLevel);

  const soundRaw = String(obj['sound'] ?? defaults.sound).toLowerCase();
  const sound: SoundMode =
    soundRaw === 'off' || soundRaw === 'chime' || soundRaw === 'voice'
      ? soundRaw
      : 'voice';

  const immRaw = String(obj['immersionBasis'] ?? 'liang').toLowerCase();
  const immersionBasis: ImmersionEyBasis =
    immRaw === 'beverage' ? 'beverage' : 'liang';

  const tempUnit = String(obj['tempUnit'] ?? 'F').toUpperCase() === 'C' ? 'C' : 'F';
  const elevUnit = String(obj['elevUnit'] ?? 'ft').toLowerCase() === 'm' ? 'm' : 'ft';
  const coffeeUnit = String(obj['coffeeUnit'] ?? 'g').toLowerCase() === 'oz' ? 'oz' : 'g';
  const waterUnitRaw = String(obj['waterUnit'] ?? 'g').toLowerCase();
  const waterUnit =
    waterUnitRaw === 'ml' || waterUnitRaw === 'oz' ? waterUnitRaw : 'g';

  return {
    experienceLevel,
    legacyLevel,
    waterUnit,
    coffeeUnit,
    tempUnit,
    elevUnit,
    sound,
    timerAudioMode:
      typeof obj['timerAudioMode'] === 'string' ? obj['timerAudioMode'] : sound,
    coach: typeof obj['coach'] === 'string' ? obj['coach'] : defaults.coach,
    theme: typeof obj['theme'] === 'string' ? obj['theme'] : defaults.theme,
    immersionBasis,
    gear: {
      grinderKey:
        typeof gearRaw['grinderKey'] === 'string'
          ? gearRaw['grinderKey']
          : defaults.gear.grinderKey,
      grinderName:
        typeof gearRaw['grinderName'] === 'string'
          ? gearRaw['grinderName']
          : defaults.gear.grinderName,
      grinderType:
        typeof gearRaw['grinderType'] === 'string'
          ? gearRaw['grinderType']
          : defaults.gear.grinderType,
      waterType:
        typeof gearRaw['waterType'] === 'string'
          ? gearRaw['waterType']
          : undefined,
      waterAlk:
        typeof gearRaw['waterAlk'] === 'string'
          ? gearRaw['waterAlk']
          : undefined,
      waterGH:
        typeof gearRaw['waterGH'] === 'string' ? gearRaw['waterGH'] : undefined,
      waterProfileKey:
        typeof obj['waterProfileKey'] === 'string'
          ? obj['waterProfileKey']
          : typeof gearRaw['waterProfileKey'] === 'string'
            ? gearRaw['waterProfileKey']
            : defaults.gear.waterProfileKey,
      filter:
        typeof gearRaw['filter'] === 'string' ? gearRaw['filter'] : undefined,
      altitudeFt:
        typeof gearRaw['altitudeFt'] === 'number' &&
        Number.isFinite(gearRaw['altitudeFt'])
          ? gearRaw['altitudeFt']
          : defaults.gear.altitudeFt,
      kettle:
        typeof obj['kettle'] === 'string'
          ? obj['kettle']
          : typeof gearRaw['kettle'] === 'string'
            ? gearRaw['kettle']
            : undefined,
      scale:
        typeof obj['scale'] === 'string'
          ? obj['scale']
          : typeof gearRaw['scale'] === 'string'
            ? gearRaw['scale']
            : undefined,
      ownedBrewers,
      brewerMaterial:
        gearRaw['brewerMaterial'] === 'ceramic' ||
        gearRaw['brewerMaterial'] === 'glass' ||
        gearRaw['brewerMaterial'] === 'metal' ||
        gearRaw['brewerMaterial'] === 'plastic'
          ? gearRaw['brewerMaterial']
          : defaults.gear.brewerMaterial,
      preheat:
        gearRaw['preheat'] === 'none' ||
        gearRaw['preheat'] === 'warm_rinse' ||
        gearRaw['preheat'] === 'boiling_rinse'
          ? gearRaw['preheat']
          : defaults.gear.preheat,
      ble:
        gearRaw['ble'] && typeof gearRaw['ble'] === 'object'
          ? (gearRaw['ble'] as Record<string, unknown>)
          : undefined,
      omniCalibration: (() => {
        const bleObj =
          gearRaw['ble'] && typeof gearRaw['ble'] === 'object'
            ? (gearRaw['ble'] as Record<string, unknown>)
            : undefined;
        if (!bleObj) return undefined;
        const d10 = parseOptNum(bleObj['omniD10Um'] !== undefined ? String(bleObj['omniD10Um']) : undefined);
        const d50 = parseOptNum(bleObj['omniD50Um'] !== undefined ? String(bleObj['omniD50Um']) : undefined);
        const d90 = parseOptNum(bleObj['omniD90Um'] !== undefined ? String(bleObj['omniD90Um']) : undefined);
        const span = parseOptNum(bleObj['omniSpan'] !== undefined ? String(bleObj['omniSpan']) : undefined);
        const dialRaw =
          bleObj['omniDial'] !== undefined && bleObj['omniDial'] !== null
            ? String(bleObj['omniDial']).trim()
            : '';
        const dial = dialRaw || undefined;
        const dialNumber = dial ? parseOptNum(dial) : undefined;
        if (
          d10 === undefined &&
          d50 === undefined &&
          d90 === undefined &&
          span === undefined &&
          !dial
        ) {
          return undefined;
        }
        const explicitOmniGrinder =
          typeof bleObj['omniGrinderKey'] === 'string'
            ? bleObj['omniGrinderKey'].trim()
            : '';
        const fallbackGearGrinder =
          typeof gearRaw['grinderKey'] === 'string' &&
          gearRaw['grinderKey'].trim()
            ? gearRaw['grinderKey'].trim()
            : defaults.gear.grinderKey;
        const rawScopeKey = explicitOmniGrinder || fallbackGearGrinder;
        const canonicalScopeId = rawScopeKey
          ? (findGrinderByNameOrId(rawScopeKey)?.id ?? rawScopeKey)
          : undefined;
        const cal: OmniParticleCalibration = canonicalScopeId
          ? { grinderId: canonicalScopeId }
          : {};
        if (dial !== undefined) cal.dial = dial;
        if (dialNumber !== undefined) cal.dialNumber = dialNumber;
        if (d10 !== undefined) cal.d10Um = d10;
        if (d50 !== undefined) cal.d50Um = d50;
        if (d90 !== undefined) cal.d90Um = d90;
        if (span !== undefined) cal.span = span;
        return cal;
      })(),
      rawExtra: { ...gearRaw },
    },
    calibrations,
    rawCalib,
    rawPrefs: { ...obj },
  };
}

export function serializePrefsMirror(prefs: UserPreferences): string {
  const mergedGear: Record<string, unknown> = {
    ...prefs.gear.rawExtra,
    grinderKey: prefs.gear.grinderKey,
    grinderName: prefs.gear.grinderName,
    grinderType: prefs.gear.grinderType,
    ownedBrewers: prefs.gear.ownedBrewers,
  };
  if (prefs.gear.altitudeFt !== undefined) {
    mergedGear['altitudeFt'] = prefs.gear.altitudeFt;
  }
  if (prefs.gear.waterProfileKey !== undefined) {
    mergedGear['waterProfileKey'] = prefs.gear.waterProfileKey;
  }
  if (prefs.gear.brewerMaterial !== undefined) {
    mergedGear['brewerMaterial'] = prefs.gear.brewerMaterial;
  }
  if (prefs.gear.preheat !== undefined) {
    mergedGear['preheat'] = prefs.gear.preheat;
  }
  if (prefs.gear.ble !== undefined || prefs.gear.omniCalibration !== undefined) {
    const rawBle = prefs.gear.ble;
    const mergedBle: Record<string, unknown> = {
      ...rawBle,
    };
    const omni = prefs.gear.omniCalibration;
    if (omni) {
      if (omni.dial !== undefined) mergedBle['omniDial'] = omni.dial;
      if (omni.d10Um !== undefined) mergedBle['omniD10Um'] = omni.d10Um;
      if (omni.d50Um !== undefined) mergedBle['omniD50Um'] = omni.d50Um;
      if (omni.d90Um !== undefined) mergedBle['omniD90Um'] = omni.d90Um;
      if (omni.span !== undefined) mergedBle['omniSpan'] = omni.span;

      // Persist omniGrinderKey when already present or whenever Omni / active grinder was updated,
      // while leaving untouched legacy v6 saves 100% byte-identical.
      const hadExplicitOmniGrinderKey =
        Boolean(rawBle) &&
        Object.prototype.hasOwnProperty.call(rawBle, 'omniGrinderKey');
      const rawOrigGrinderKey =
        typeof prefs.gear.rawExtra?.['grinderKey'] === 'string'
          ? prefs.gear.rawExtra['grinderKey'].trim()
          : '';
      const origCanonicalGrinderId = rawOrigGrinderKey
        ? (findGrinderByNameOrId(rawOrigGrinderKey)?.id ?? rawOrigGrinderKey)
        : '';
      const currentCanonicalGrinderId =
        findGrinderByNameOrId(prefs.gear.grinderKey)?.id ??
        prefs.gear.grinderKey;
      const omniValuesChangedFromRawBle =
        !rawBle ||
        (omni.dial !== undefined &&
          String(rawBle['omniDial'] ?? '') !== omni.dial) ||
        (omni.d50Um !== undefined && Number(rawBle['omniD50Um']) !== omni.d50Um) ||
        (omni.d10Um !== undefined && Number(rawBle['omniD10Um']) !== omni.d10Um) ||
        (omni.d90Um !== undefined && Number(rawBle['omniD90Um']) !== omni.d90Um);
      const activeGrinderDivergedFromOmni =
        Boolean(omni.grinderId) &&
        (omni.grinderId !== currentCanonicalGrinderId ||
          (origCanonicalGrinderId !== '' &&
            omni.grinderId !== origCanonicalGrinderId));
      if (
        omni.grinderId &&
        (hadExplicitOmniGrinderKey ||
          omniValuesChangedFromRawBle ||
          activeGrinderDivergedFromOmni)
      ) {
        mergedBle['omniGrinderKey'] = omni.grinderId;
      }
    }
    mergedGear['ble'] = mergedBle;
  }

  const mergedCalib: Record<string, unknown> = { ...prefs.rawCalib };
  for (const [k, cal] of Object.entries(prefs.calibrations)) {
    mergedCalib[k] = cal;
  }

  const merged: Record<string, unknown> = {
    ...prefs.rawPrefs,
    level: mapExperienceToLegacyLevel(prefs.experienceLevel),
    waterUnit: prefs.waterUnit,
    coffeeUnit: prefs.coffeeUnit,
    tempUnit: prefs.tempUnit,
    elevUnit: prefs.elevUnit,
    sound: prefs.sound,
    coach: prefs.coach,
    theme: prefs.theme,
    immersionBasis: prefs.immersionBasis,
    ownedBrewers: prefs.gear.ownedBrewers,
    gear: mergedGear,
    calib: mergedCalib,
  };
  if (prefs.gear.waterProfileKey !== undefined) {
    merged['waterProfileKey'] = prefs.gear.waterProfileKey;
  }
  if (prefs.timerAudioMode !== undefined) {
    merged['timerAudioMode'] = prefs.timerAudioMode;
  }

  return JSON.stringify(merged);
}

// ---------------------------------------------------------------------------
// 5. Deduplicated Coffee Shelf Builder (History ∪ Prices -> Exact Coffee Count)
// ---------------------------------------------------------------------------

/**
 * Build the deduplicated coffee shelf from tasting history + price bags.
 * Matches legacy BeanTelligence grouping by normalized `(roaster || coffeeName)`
 * so uncupped bags in Prices CSV appear on the shelf without losing any `coffee_id`.
 */
export function buildCoffeeShelf(
  tastings: readonly TastingRecord[],
  priceBags: readonly PriceBagRecord[],
): CoffeeBag[] {
  const byKey = new Map<string, CoffeeBag>();

  for (const t of tastings) {
    const key = normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName);
    if (!key || key === '||') continue;

    const existing = byKey.get(key);
    const notesList = parseBagNotesList(t.coffee.bagNotesRaw);
    const rating = t.quick.ratingStars;
    const cvaScore = t.cva.totalScore;
    const brewTimestamp = t.savedAt || t.cuppingDate;
    const originSplit = splitCombinedOriginAndRegion(t.coffee.origin);
    const resolvedRegion =
      t.coffee.region?.trim() || originSplit?.region || undefined;
    const resolvedOrigin =
      originSplit &&
      (!t.coffee.region ||
        t.coffee.region.trim().toLowerCase() ===
          originSplit.region.toLowerCase())
        ? originSplit.country
        : canonicalizeOriginCountry(t.coffee.origin);

    if (!existing) {
      byKey.set(key, {
        id: t.coffeeId || key,
        coffeeId: t.coffeeId || key,
        legacyCoffeeIds: t.coffeeId ? [t.coffeeId] : [],
        roaster: t.coffee.roaster.trim(),
        name: t.coffee.coffeeName.trim(),
        origin: resolvedOrigin,
        region: resolvedRegion,
        varietal: t.coffee.varietal?.trim(),
        species: t.coffee.species ?? 'arabica',
        blend: t.coffee.blend ?? false,
        roastLevel: t.coffee.roastLevel,
        process: t.coffee.process,
        decaf: t.coffee.decaf,
        decafProcess: t.coffee.decafProcess,
        elevationClass: t.coffee.elevationClass,
        elevationM: t.coffee.elevationM,
        roastDate: t.coffee.roastDate,
        bagNotes: notesList,
        bagNotesRaw: t.coffee.bagNotesRaw,
        detailsGuessed: t.coffee.detailsGuessed,
        isFrozen: t.coffee.isFrozen,
        frozenDate: t.coffee.frozenDate,
        freezeDaysOffset: t.coffee.freezeDaysOffset,
        brewCount: 1,
        goldLockedTastingId: t.dialIn.locked ? t.id : undefined,
        bestRatingStars: rating,
        bestCvaScore: cvaScore,
        lastBrewedAt: brewTimestamp || undefined,
      });
    } else {
      if (
        t.coffeeId &&
        existing.legacyCoffeeIds &&
        !existing.legacyCoffeeIds.includes(t.coffeeId)
      ) {
        existing.legacyCoffeeIds.push(t.coffeeId);
      }
      existing.brewCount = (existing.brewCount ?? 0) + 1;
      if (t.dialIn.locked) existing.goldLockedTastingId = t.id;
      if (
        rating !== undefined &&
        (existing.bestRatingStars === undefined || rating > existing.bestRatingStars)
      ) {
        existing.bestRatingStars = rating;
      }
      if (
        cvaScore !== undefined &&
        (existing.bestCvaScore === undefined || cvaScore > existing.bestCvaScore)
      ) {
        existing.bestCvaScore = cvaScore;
      }
      if (
        brewTimestamp &&
        (!existing.lastBrewedAt || brewTimestamp > existing.lastBrewedAt)
      ) {
        existing.lastBrewedAt = brewTimestamp;
      }
      // Enrich missing metadata from subsequent rows without clobbering known data
      if (existing.roastLevel === 'unknown' && t.coffee.roastLevel !== 'unknown') {
        existing.roastLevel = t.coffee.roastLevel;
      }
      if (existing.process === 'unknown' && t.coffee.process !== 'unknown') {
        existing.process = t.coffee.process;
      }
      if (!existing.origin && resolvedOrigin) {
        existing.origin = resolvedOrigin;
      }
      if (!existing.region && resolvedRegion) {
        existing.region = resolvedRegion;
      }
      if (!existing.varietal && t.coffee.varietal?.trim()) {
        existing.varietal = t.coffee.varietal.trim();
      }
      if (existing.elevationM === undefined && t.coffee.elevationM !== undefined) {
        existing.elevationM = t.coffee.elevationM;
        existing.elevationClass = normalizeElevationClass(
          t.coffee.elevationClassRaw,
          t.coffee.elevationM,
        );
      }
      if (!existing.roastDate && t.coffee.roastDate) {
        existing.roastDate = t.coffee.roastDate;
      }
      if (existing.bagNotes.length === 0 && notesList.length > 0) {
        existing.bagNotes = notesList;
        existing.bagNotesRaw = t.coffee.bagNotesRaw;
      }
    }
  }

  // Merge Prices CSV (enriches existing coffees AND adds uncupped bags to the shelf)
  for (let i = 0; i < priceBags.length; i++) {
    const pb = priceBags[i]!;
    const key = normalizeCoffeeIdentityKey(pb.roaster, pb.coffee);
    if (!key || key === '||') continue;

    const weightG = toWeightGrams(pb.bagSize, pb.sizeUnit);
    const existing = byKey.get(key);

    if (existing) {
      if (pb.bagPrice !== undefined) existing.price = pb.bagPrice;
      if (pb.currency) existing.currency = pb.currency;
      if (weightG !== undefined) existing.bagWeightG = weightG;
      if (pb.remainingG !== undefined) existing.remainingG = pb.remainingG;
      if (pb.finished) existing.finished = true;
      if (!existing.roastDate && pb.roastDate) existing.roastDate = pb.roastDate;
      if (existing.roastLevel === 'unknown' && pb.roastLevel) {
        existing.roastLevel = normalizeRoastLevel(pb.roastLevel);
      }
      if (pb.city) existing.purchaseCity = pb.city;
      if (pb.state) existing.purchaseState = pb.state;
      if (pb.date) existing.purchaseDate = pb.date;
    } else {
      const roastLevel = normalizeRoastLevel(pb.roastLevel);
      byKey.set(key, {
        id: `bag-${i + 1}-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        coffeeId: `bag-${i + 1}`,
        roaster: pb.roaster.trim(),
        name: pb.coffee.trim(),
        origin: '',
        species: 'arabica',
        blend: false,
        roastLevel,
        process: 'unknown',
        decaf: false,
        elevationClass: 'unknown',
        roastDate: pb.roastDate || undefined,
        bagNotes: [],
        bagWeightG: weightG,
        remainingG: pb.remainingG,
        price: pb.bagPrice,
        currency: pb.currency || '$',
        finished: pb.finished,
        purchaseCity: pb.city || undefined,
        purchaseState: pb.state || undefined,
        purchaseDate: pb.date || undefined,
        brewCount: 0,
      });
    }
  }

  return Array.from(byKey.values());
}

/** Count active cafe drink entries (excluding location-seed rows that have neither shop nor drink). */
export function countActiveCafeDrinks(
  shopDrinks: readonly ShopDrinkRecord[],
): number {
  return shopDrinks.filter(
    (d) => d.shop.trim().length > 0 || d.drink.trim().length > 0,
  ).length;
}
