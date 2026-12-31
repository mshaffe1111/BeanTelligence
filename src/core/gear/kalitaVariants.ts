/**
 * All 9 Physical Kalita Drippers — Real Drain-Floor Hydrodynamics, Thermal Mass & Paper Geometry (`BT-165`).
 *
 * Grounded in Jonathan Gagné (*The Physics of Filter Coffee* — flat-bottom drain-hole paper blinding,
 * wall thermal mass c_p, and Darcy bed-depth scaling) plus Niigata Tsubame embossed floor engineering,
 * Hasami Nagasaki porcelain thermal sink behavior, borosilicate fluted drainage, and classic Kalita #102
 * 3-hole sloped trapezoid wedge percolation.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import {
  ALL_KALITA_VARIANT_IDS,
  type KalitaVariantId,
  type KalitaVariantSpec,
} from '../contracts';

export const DEFAULT_KALITA_VARIANT_ID: KalitaVariantId = 'wave_185_steel';

const KALITA_VARIANT_ID_SET: ReadonlySet<string> = new Set<string>(
  ALL_KALITA_VARIANT_IDS,
);

export function isKalitaVariantId(value: unknown): value is KalitaVariantId {
  return typeof value === 'string' && KALITA_VARIANT_ID_SET.has(value);
}

export function normalizeKalitaVariantId(
  raw?: string | null,
): KalitaVariantId {
  if (!raw) return DEFAULT_KALITA_VARIANT_ID;
  const trimmed = raw.trim().toLowerCase();
  if (isKalitaVariantId(trimmed)) return trimmed;
  if (trimmed.includes('102') || trimmed.includes('trapezoid') || trimmed.includes('wedge')) {
    return 'kalita_102_trapezoid';
  }
  if (trimmed.includes('tsubame') && trimmed.includes('155')) {
    return 'tsubame_155_copper';
  }
  if (trimmed.includes('tsubame') && trimmed.includes('copper')) {
    return 'tsubame_185_copper';
  }
  if (trimmed.includes('tsubame')) {
    return 'tsubame_185_steel';
  }
  if ((trimmed.includes('ceramic') || trimmed.includes('hasami') || trimmed.includes('porcelain')) && trimmed.includes('155')) {
    return 'wave_155_ceramic';
  }
  if (trimmed.includes('ceramic') || trimmed.includes('hasami') || trimmed.includes('porcelain')) {
    return 'wave_185_ceramic';
  }
  if (trimmed.includes('glass')) {
    return 'wave_185_glass';
  }
  if (trimmed.includes('155')) {
    return 'wave_155_steel';
  }
  return DEFAULT_KALITA_VARIANT_ID;
}

export const KALITA_VARIANT_BY_ID: Record<KalitaVariantId, KalitaVariantSpec> = {
  wave_185_steel: {
    id: 'wave_185_steel',
    name: 'Kalita Wave 185 Stamped Steel',
    shortLabel: 'Wave 185 Steel',
    tag: '#185 · Steel',
    sizeClass: '185',
    brewerMaterial: 'metal',
    drainGeometry: 'flat_stamped_3hole',
    paperType: 'wave_185',
    paperLabel: '#185 Wave Flat Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 18,
    defaultWaterG: 288,
    recommendedDoseRangeG: [18, 32],
    overflowWarningAboveDoseG: null,
    shallowBedWarningBelowDoseG: 15,
    grindDeltaUm: 35,
    tempDeltaF: 0.5,
    slurryThermalDeltaF: 1.2,
    drawdownDeltaS: 14,
    eyShiftPct: -0.15,
    proneToPaperSag: true,
    preheatCue:
      'Rinse #185 wave paper lightly straight down the center without pressing the bottom flat onto the stamped steel floor, then discard rinse.',
    pourPatternCue:
      'Pour in calm nickel-sized inner circles (~1.5 cm shallow head) and skip aggressive swirls so wet paper never suction-seals the 3 drain holes.',
    physicsNote:
      'Stamped stainless flat-bottom: coarsen grind +35 µm so wet #185 wave paper stays lifted off the 3 drain holes.',
    scienceWhy:
      'Standard stamped-steel Wave 185 has a shallow floor clearance where hydrostatic slurry weight can press wet paper flat over the 3 drain holes; coarsening +35 µm with calm inner-circle pours prevents paper-seal stalling.',
    evidenceTier: 'physics_model',
  },

  wave_155_steel: {
    id: 'wave_155_steel',
    name: 'Kalita Wave 155 Stamped Steel',
    shortLabel: 'Wave 155 Compact',
    tag: '#155 · Steel',
    sizeClass: '155',
    brewerMaterial: 'metal',
    drainGeometry: 'flat_stamped_3hole',
    paperType: 'wave_155',
    paperLabel: '#155 Compact Wave Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 15,
    defaultWaterG: 240,
    recommendedDoseRangeG: [11, 18],
    overflowWarningAboveDoseG: 19.5,
    shallowBedWarningBelowDoseG: null,
    grindDeltaUm: 25,
    tempDeltaF: 1.0,
    slurryThermalDeltaF: 1.4,
    drawdownDeltaS: 8,
    eyShiftPct: 0.05,
    proneToPaperSag: true,
    preheatCue:
      'Rinse #155 compact wave paper gently in the center without flattening the 20 pleats or pressing the paper onto the 3 stamped holes.',
    pourPatternCue:
      'Feed tight coin-sized center pulses keeping slurry below the compact #155 rim so the deeper solo column extracts evenly without stalling.',
    physicsNote:
      'Compact solo stainless bed: narrower 155 floor builds proper bed depth on 11 to 18g cups while +25 µm prevents stamped-floor paper sag.',
    scienceWhy:
      'The narrower 155 base builds a taller, sweeter Darcy column on 11-18g solo doses than a wide 185, while +25 µm anti-sag coarsening and +1.0°F single-cup metal compensation keep flow crisp.',
    evidenceTier: 'physics_model',
  },

  tsubame_185_steel: {
    id: 'tsubame_185_steel',
    name: 'Kalita Wave 185 Tsubame Polished Steel',
    shortLabel: 'Tsubame 185 Steel',
    tag: '#185 · Raised',
    sizeClass: '185',
    brewerMaterial: 'metal',
    drainGeometry: 'tsubame_raised_3hole',
    paperType: 'wave_185',
    paperLabel: '#185 Wave Flat Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 18,
    defaultWaterG: 288,
    recommendedDoseRangeG: [18, 32],
    overflowWarningAboveDoseG: null,
    shallowBedWarningBelowDoseG: 15,
    grindDeltaUm: -30,
    tempDeltaF: 0,
    slurryThermalDeltaF: 0.8,
    drawdownDeltaS: -18,
    eyShiftPct: 0.4,
    proneToPaperSag: false,
    preheatCue:
      'Rinse #185 wave paper with hot water over the embossed Niigata Tsubame drain ridges so pleats stand tall and air vents freely.',
    pourPatternCue:
      'Pour steady concentric center-out circles; the raised Tsubame drain floor prevents paper suction and drains ~18s faster.',
    physicsNote:
      'Hand-polished Niigata Tsubame steel with raised drain floor prevents paper seal, unlocking -30 µm finer grinds and ~18s faster drawdown.',
    scienceWhy:
      'Precision-embossed Tsubame floor ribs suspend wet #185 wave paper clear of the 3 exit holes, eliminating stamped-steel suction choke and unlocking -30 µm finer grinds for sweeter, higher-clarity extraction.',
    evidenceTier: 'physics_model',
  },

  tsubame_185_copper: {
    id: 'tsubame_185_copper',
    name: 'Kalita Wave 185 Tsubame Copper',
    shortLabel: 'Tsubame 185 Copper',
    tag: '#185 · Copper',
    sizeClass: '185',
    brewerMaterial: 'metal',
    drainGeometry: 'tsubame_raised_3hole',
    paperType: 'wave_185',
    paperLabel: '#185 Wave Flat Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 18,
    defaultWaterG: 288,
    recommendedDoseRangeG: [18, 32],
    overflowWarningAboveDoseG: null,
    shallowBedWarningBelowDoseG: 15,
    grindDeltaUm: -30,
    tempDeltaF: -1.0,
    slurryThermalDeltaF: 0.5,
    drawdownDeltaS: -20,
    eyShiftPct: 0.45,
    proneToPaperSag: false,
    preheatCue:
      'Flash-rinse #185 wave paper with hot water; hammered Tsubame copper heats instantaneously across the entire basket.',
    pourPatternCue:
      'Pour brisk, even center-out pulses to keep the fast-draining raised copper floor and conductive walls thermally locked.',
    physicsNote:
      'Hand-hammered Niigata copper combines ultra-fast thermal response (-1°F) with raised Tsubame drain channels (-30 µm finer grind).',
    scienceWhy:
      'Pure copper (k ~ 398 W/m*K) reaches thermal equilibrium instantly upon filter rinse while the raised Tsubame drain floor prevents paper blinding, pairing -30 µm finer grinds with -1°F poised heat.',
    evidenceTier: 'physics_model',
  },

  tsubame_155_copper: {
    id: 'tsubame_155_copper',
    name: 'Kalita Wave 155 Tsubame Copper',
    shortLabel: 'Tsubame 155 Copper',
    tag: '#155 · Copper',
    sizeClass: '155',
    brewerMaterial: 'metal',
    drainGeometry: 'tsubame_raised_3hole',
    paperType: 'wave_155',
    paperLabel: '#155 Compact Wave Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 15,
    defaultWaterG: 240,
    recommendedDoseRangeG: [11, 18],
    overflowWarningAboveDoseG: 19.5,
    shallowBedWarningBelowDoseG: null,
    grindDeltaUm: -35,
    tempDeltaF: -0.5,
    slurryThermalDeltaF: 0.6,
    drawdownDeltaS: -22,
    eyShiftPct: 0.5,
    proneToPaperSag: false,
    preheatCue:
      'Rinse #155 compact wave paper hot to warm the hammered copper walls instantly, discard rinse, and level solo grounds.',
    pourPatternCue:
      'Pour crisp coin-sized pulses into the compact #155 bed; raised Tsubame ribs drain briskly without solo-cup stalling.',
    physicsNote:
      'Single-cup Tsubame hammered copper with embossed drain floor unlocks -35 µm finer grinds for sparkling solo sweetness.',
    scienceWhy:
      'Combining the compact 155 single-cup column with Tsubame embossed floor ribs and instant copper thermal response eliminates solo-cup clogging and unlocks -35 µm finer extraction.',
    evidenceTier: 'physics_model',
  },

  wave_185_ceramic: {
    id: 'wave_185_ceramic',
    name: 'Kalita Wave 185 Hasami Porcelain',
    shortLabel: 'Hasami 185 Ceramic',
    tag: '#185 · Ceramic',
    sizeClass: '185',
    brewerMaterial: 'ceramic',
    drainGeometry: 'molded_rib_3hole',
    paperType: 'wave_185',
    paperLabel: '#185 Wave Flat Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 18,
    defaultWaterG: 288,
    recommendedDoseRangeG: [18, 32],
    overflowWarningAboveDoseG: null,
    shallowBedWarningBelowDoseG: 15,
    grindDeltaUm: -10,
    tempDeltaF: 2.0,
    slurryThermalDeltaF: 1.8,
    drawdownDeltaS: -6,
    eyShiftPct: 0.25,
    proneToPaperSag: false,
    preheatCue:
      'Preheat Hasami 185 porcelain thoroughly with a full boiling-water rinse over your #185 wave paper so the dense ceramic walls do not steal bloom heat.',
    pourPatternCue:
      'Pour steady center-out circles; rigid glazed porcelain ribs hold wave pleats open while retaining late-brew heat.',
    physicsNote:
      'Hasami porcelain ribs keep wave pleats open (-10 µm vs base) while high ceramic thermal mass calls for +2°F kettle heat and a boiling preheat.',
    scienceWhy:
      'Molded Hasami porcelain standoffs prevent wet paper from sealing the 3 holes (-10 µm cleaner flow than stamped steel), while +2°F kettle compensation offsets porcelain wall specific-heat absorption.',
    evidenceTier: 'physics_model',
  },

  wave_155_ceramic: {
    id: 'wave_155_ceramic',
    name: 'Kalita Wave 155 Hasami Porcelain',
    shortLabel: 'Hasami 155 Ceramic',
    tag: '#155 · Ceramic',
    sizeClass: '155',
    brewerMaterial: 'ceramic',
    drainGeometry: 'molded_rib_3hole',
    paperType: 'wave_155',
    paperLabel: '#155 Compact Wave Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 15,
    defaultWaterG: 240,
    recommendedDoseRangeG: [11, 18],
    overflowWarningAboveDoseG: 19.5,
    shallowBedWarningBelowDoseG: null,
    grindDeltaUm: -15,
    tempDeltaF: 2.0,
    slurryThermalDeltaF: 2.0,
    drawdownDeltaS: -10,
    eyShiftPct: 0.3,
    proneToPaperSag: false,
    preheatCue:
      'Give the compact Hasami 155 porcelain a generous boiling-water rinse with #155 wave paper seated so solo-cup slurry heat stays high.',
    pourPatternCue:
      'Pour calm coin-sized pulses into the preheated #155 porcelain bed for syrupy, thermally stable single-cup sweetness.',
    physicsNote:
      'Compact Hasami porcelain holds steady single-cup thermal mass (+2°F preheat offset) with clog-resistant glazed drain ribs (-15 µm).',
    scienceWhy:
      'Small 11-18g solo slurries lose heat fast into cold ceramic unless preheated; +2°F kettle compensation and glazed Hasami drain standoffs (-15 µm) deliver syrupy, stall-free single cups.',
    evidenceTier: 'physics_model',
  },

  wave_185_glass: {
    id: 'wave_185_glass',
    name: 'Kalita Wave 185 Borosilicate Glass',
    shortLabel: 'Wave 185 Glass',
    tag: '#185 · Glass',
    sizeClass: '185',
    brewerMaterial: 'glass',
    drainGeometry: 'molded_rib_3hole',
    paperType: 'wave_185',
    paperLabel: '#185 Wave Flat Paper',
    nativeFilterMedium: 'paper_flat',
    defaultDoseG: 18,
    defaultWaterG: 288,
    recommendedDoseRangeG: [18, 32],
    overflowWarningAboveDoseG: null,
    shallowBedWarningBelowDoseG: 15,
    grindDeltaUm: -20,
    tempDeltaF: 1.0,
    slurryThermalDeltaF: 1.0,
    drawdownDeltaS: -14,
    eyShiftPct: 0.3,
    proneToPaperSag: false,
    preheatCue:
      'Wet #185 wave paper thoroughly with hot water first so the pleats cling evenly to the smooth borosilicate glass wall and warm the base.',
    pourPatternCue:
      'Pour smooth concentric spirals; the raised borosilicate glass drain ring gives brisk, clog-free Wave 185 flow.',
    physicsNote:
      'Borosilicate glass with molded drain ring delivers brisk unclogged Wave 185 flow (-20 µm) with moderate glass thermal mass (+1°F).',
    scienceWhy:
      'Kalita’s molded borosilicate floor ring prevents 3-hole paper suction (-20 µm finer grind and ~14s brisker drawdown than stamped steel), with +1°F kettle heat compensating moderate glass thermal capacity.',
    evidenceTier: 'physics_model',
  },

  kalita_102_trapezoid: {
    id: 'kalita_102_trapezoid',
    name: 'Kalita 102 Trapezoid Wedge',
    shortLabel: 'Kalita 102 Trapezoid',
    tag: '#102 · Wedge',
    sizeClass: '102',
    brewerMaterial: 'ceramic',
    drainGeometry: 'trapezoid_wedge_3hole',
    paperType: 'trapezoid_102',
    paperLabel: '#102 Trapezoid Wedge Paper',
    nativeFilterMedium: 'paper_cone',
    defaultDoseG: 16,
    defaultWaterG: 256,
    recommendedDoseRangeG: [14, 26],
    overflowWarningAboveDoseG: 28,
    shallowBedWarningBelowDoseG: 11,
    grindDeltaUm: 20,
    tempDeltaF: 1.5,
    slurryThermalDeltaF: 1.3,
    drawdownDeltaS: 16,
    eyShiftPct: 0.15,
    proneToPaperSag: false,
    preheatCue:
      'Fold the bottom and side crimped seams of your #102 trapezoid wedge paper in opposite directions, seat snug in the Kalita 102, and rinse hot.',
    pourPatternCue:
      'Pour from the center outward in gentle oval strokes along the V-wedge ridge (never wave-pleat circles) for classic rounded 3-hole sweetness.',
    physicsNote:
      'Classic Melitta-style 3-hole sloped V-wedge using folded #102 trapezoid paper (+20 µm coarser for deeper wedge column and rounded body).',
    scienceWhy:
      'Unlike flat Wave baskets, the Kalita 102 converges into a sloped trapezoid V-wedge using folded #102 paper (not wave pleats), creating a deeper central bed over 3 bottom holes that calls for +20 µm coarser grinds and oval ridge pours.',
    evidenceTier: 'physics_model',
  },
};

export const KALITA_VARIANTS: readonly KalitaVariantSpec[] =
  ALL_KALITA_VARIANT_IDS.map((id) => KALITA_VARIANT_BY_ID[id]);

export function getKalitaVariantSpec(
  id?: KalitaVariantId | string | null,
): KalitaVariantSpec {
  return KALITA_VARIANT_BY_ID[normalizeKalitaVariantId(id)];
}
