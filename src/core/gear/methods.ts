/**
 * Universal 14-Brew-Method Catalog with Peer-Reviewed Extraction Physics Parameters.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  BrewMethodSpec,
  LegacyRecordMethodId,
} from '../contracts';
import { ALL_BREW_METHOD_IDS } from '../contracts';

export interface BrewMethodCupPreset {
  label: string;
  waterG: number;
}

export interface BrewMethodRichInfo extends BrewMethodSpec {
  /** Typical slurry thermal loss factor in °F during drawdown/steep. */
  thermalLossF: number;
  /** Default cup size presets for quick selector UI. */
  cupPresets: BrewMethodCupPreset[];
  /** Plain-English cup character summary. */
  character: string;
  pros: string[];
  cons: string[];
  gearNeeded: string[];
}

export const BREW_METHODS: Record<BrewMethodId, BrewMethodRichInfo> = {
  v60: {
    id: 'v60',
    name: 'Hario V60',
    shortName: 'V60',
    legacyDisplayNames: ['Hario V60', 'V60', 'Cone pour-over'],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'pulse', 'flash', 'iceafter'],
    defaultRatio: 16.0,
    minRatio: 14.0,
    maxRatio: 18.0,
    defaultDoseG: 18,
    defaultWaterG: 288,
    defaultTempF: 203,
    defaultGrindUm: 660,
    grindRangeUm: [480, 840],
    defaultBrewTimeS: 190,
    retentionRatio: 2.0,
    filterMedium: 'paper_cone',
    targetTdsRangePct: [1.25, 1.5],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'v60_cone',
    description: 'Spiral-ribbed 60° cone pour-over that rewards clean pouring with sparkling flavor clarity.',
    scienceNote: 'Fast cone percolation minimizes bypass when poured steadily; thin paper traps oils while preserving bright organic acids.',
    thermalLossF: 3.5,
    cupPresets: [
      { label: '1 Cup (250g)', waterG: 250 },
      { label: 'Mug (300g)', waterG: 300 },
      { label: 'Share (500g)', waterG: 500 },
    ],
    character: 'Clean, bright, high-clarity cup with crisp acidity and layered aromatics.',
    pros: ['Maximum flavor clarity', 'Fast 3-minute brew', 'Responds immediately to dial-in'],
    cons: ['Sensitive to pour technique and grind uniformity'],
    gearNeeded: ['Hario V60 dripper', 'V60 cone paper filters', 'Gooseneck kettle', '0.1g scale'],
  },

  kalita: {
    id: 'kalita',
    name: 'Kalita Wave',
    shortName: 'Kalita',
    legacyDisplayNames: ['Kalita Wave', 'Flat-bottom pour-over', 'Kalita'],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'pulse', 'flash', 'iceafter'],
    defaultRatio: 16.0,
    minRatio: 14.5,
    maxRatio: 17.5,
    defaultDoseG: 18,
    defaultWaterG: 288,
    defaultTempF: 202,
    defaultGrindUm: 685,
    grindRangeUm: [520, 860],
    defaultBrewTimeS: 195,
    retentionRatio: 2.0,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [1.25, 1.5],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'kalita_wave',
    description: 'Flat-bottomed wave-filter dripper engineered for even extraction and rounded sweetness.',
    scienceNote: 'Flat bed geometry produces more uniform water path lengths across the grounds than a steep cone, reducing channeling variance.',
    thermalLossF: 3.2,
    cupPresets: [
      { label: '1 Cup (250g)', waterG: 250 },
      { label: 'Mug (300g)', waterG: 300 },
      { label: '2 Cups (480g)', waterG: 480 },
    ],
    character: 'Sweet, balanced, round body with forgiving consistency.',
    pros: ['Very forgiving pour dynamics', 'Enhanced sweetness and balance', 'Consistent drawdown'],
    cons: ['Wave filters cost slightly more', 'Slightly less razor-sharp brightness than V60'],
    gearNeeded: ['Kalita Wave 155/185', 'Wave paper filters', 'Gooseneck kettle', '0.1g scale'],
  },

  chemex: {
    id: 'chemex',
    name: 'Chemex',
    shortName: 'Chemex',
    legacyDisplayNames: ['Chemex'],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'pulse', 'flash', 'iceafter'],
    defaultRatio: 16.2,
    minRatio: 14.5,
    maxRatio: 17.8,
    defaultDoseG: 26,
    defaultWaterG: 420,
    defaultTempF: 203,
    defaultGrindUm: 760,
    grindRangeUm: [600, 960],
    defaultBrewTimeS: 245,
    retentionRatio: 2.1,
    filterMedium: 'paper_thick',
    targetTdsRangePct: [1.18, 1.42],
    targetEyRangePct: [18.5, 21.5],
    vesselGeometryKey: 'chemex_carafe',
    description: 'Iconic hourglass carafe with heavy bonded filters for tea-like elegance and zero sediment.',
    scienceNote: 'Chemex bonded paper is ~20–30% denser than standard cone filters, trapping lipid micro-droplets and fines and requiring a coarser grind.',
    thermalLossF: 4.5,
    cupPresets: [
      { label: 'Solo (320g)', waterG: 320 },
      { label: 'Classic (420g)', waterG: 420 },
      { label: 'Carafe (650g)', waterG: 650 },
    ],
    character: 'Ultra-clean, silky, tea-like clarity with zero bitterness or oils.',
    pros: ['Unmatched clarity and clean finish', 'Brews effortlessly for 2–4 people'],
    cons: ['Thorough filter rinse required to avoid papery taste', 'Longer drawdown'],
    gearNeeded: ['Chemex carafe', 'Bonded square/circle Chemex filters', 'Kettle', '0.1g scale'],
  },

  switch: {
    id: 'switch',
    name: 'Hario Switch',
    shortName: 'Switch',
    legacyDisplayNames: ['Hario Switch', 'Switch'],
    category: 'hybrid',
    extractionPhysics: 'hybrid',
    supportsTechniques: ['standard', 'flash', 'iceafter'],
    defaultRatio: 15.5,
    minRatio: 13.5,
    maxRatio: 17.0,
    defaultDoseG: 18,
    defaultWaterG: 279,
    defaultTempF: 202,
    defaultGrindUm: 650,
    grindRangeUm: [490, 840],
    defaultBrewTimeS: 210,
    retentionRatio: 2.0,
    filterMedium: 'paper_cone',
    targetTdsRangePct: [1.28, 1.54],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'hario_switch',
    description: 'Glass V60 with a steel-ball immersion valve combining pour-over clarity with steep sweetness.',
    scienceNote: 'Hybrid open-bloom percolation followed by closed-valve immersion evens out extraction concentration gradients (Liang 2021) before clean paper filtration.',
    thermalLossF: 3.0,
    cupPresets: [
      { label: '1 Cup (240g)', waterG: 240 },
      { label: 'Mug (280g)', waterG: 280 },
      { label: 'Large (320g)', waterG: 320 },
    ],
    character: 'Juicy, sweet, ultra-repeatable with pour-over clarity and immersion body.',
    pros: ['Effortless repeatability', 'No gooseneck required for immersion phase', 'Best of both worlds'],
    cons: ['Limited single-batch capacity (~320g on size 02)'],
    gearNeeded: ['Hario Switch (02 or 03)', 'V60 paper filters', 'Kettle', '0.1g scale'],
  },

  clever: {
    id: 'clever',
    name: 'Clever Dripper',
    shortName: 'Clever',
    legacyDisplayNames: ['Clever Dripper', 'Clever'],
    category: 'hybrid',
    extractionPhysics: 'hybrid',
    supportsTechniques: ['standard', 'flash', 'iceafter'],
    defaultRatio: 15.2,
    minRatio: 13.5,
    maxRatio: 16.8,
    defaultDoseG: 18,
    defaultWaterG: 274,
    defaultTempF: 202,
    defaultGrindUm: 615,
    grindRangeUm: [470, 800],
    defaultBrewTimeS: 205,
    retentionRatio: 2.0,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [1.3, 1.55],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'clever_dripper',
    description: 'Foolproof steep-and-release brewer: steep like a French press, drain cleanly through paper.',
    scienceNote: 'Adding water before coffee reduces fine migration to the filter bottom, cutting drawdown stalling while preserving full immersion uniformity.',
    thermalLossF: 2.5,
    cupPresets: [
      { label: '1 Cup (250g)', waterG: 250 },
      { label: 'Mug (300g)', waterG: 300 },
      { label: 'Large (400g)', waterG: 400 },
    ],
    character: 'Lush, sweet, crystal-clean, and nearly impossible to mess up.',
    pros: ['Zero pouring skill needed', 'Very forgiving grind window', 'Easy cleanup'],
    cons: ['Slightly less sparkling acidity than open V60 percolation'],
    gearNeeded: ['Clever Dripper', '#4 Melitta trapezoid paper filters', 'Kettle', 'Scale'],
  },

  siphon: {
    id: 'siphon',
    name: 'Vacuum Siphon',
    shortName: 'Siphon',
    legacyDisplayNames: ['Siphon', 'Vacuum Siphon', 'Syphon'],
    category: 'hybrid',
    extractionPhysics: 'hybrid',
    supportsTechniques: ['standard', 'iceafter'],
    defaultRatio: 15.5,
    minRatio: 14.0,
    maxRatio: 17.0,
    defaultDoseG: 22,
    defaultWaterG: 341,
    defaultTempF: 200,
    defaultGrindUm: 610,
    grindRangeUm: [470, 760],
    defaultBrewTimeS: 165,
    retentionRatio: 1.95,
    filterMedium: 'cloth',
    targetTdsRangePct: [1.3, 1.55],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'vacuum_siphon',
    description: 'Theatrical vapor-pressure full immersion followed by rapid vacuum cloth drawdown.',
    scienceNote: 'Vapor pressure holds slurry temperature tightly near ~92–94°C during full immersion, while cloth filtration keeps aromatic oils without silt.',
    thermalLossF: 1.0,
    cupPresets: [
      { label: '2-Cup (260g)', waterG: 260 },
      { label: '3-Cup (340g)', waterG: 340 },
      { label: '5-Cup (520g)', waterG: 520 },
    ],
    character: 'Aromatic, velvety, silky-clean with glowing clarity and plush mouthfeel.',
    pros: ['Remarkable aroma retention', 'Silky cloth-filtered texture', 'Showpiece ritual'],
    cons: ['Delicate glassware', 'Cloth filter requires clean cold-water storage'],
    gearNeeded: ['Siphon brewer', 'Heat source (halogen/butane)', 'Cloth or paper filter', 'Bamboo paddle'],
  },

  aeropress: {
    id: 'aeropress',
    name: 'AeroPress',
    shortName: 'AeroPress',
    legacyDisplayNames: ['AeroPress', 'Aeropress'],
    category: 'hybrid',
    extractionPhysics: 'hybrid',
    supportsTechniques: ['standard', 'flash', 'iceafter'],
    defaultRatio: 14.5,
    minRatio: 6.0,
    maxRatio: 17.0,
    defaultDoseG: 15,
    defaultWaterG: 218,
    defaultTempF: 198,
    defaultGrindUm: 500,
    grindRangeUm: [340, 720],
    defaultBrewTimeS: 135,
    retentionRatio: 1.8,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [1.35, 1.68],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'aeropress_cylinder',
    description: 'Compact immersion + gentle air-pressure plunger for fast, sweet, travel-ready cups.',
    scienceNote: 'Gentle pneumatic pressing (~0.5–0.7 bar) extracts slightly lower liquid retention (~1.8 g/g) than gravity filters; pressing hard through the hiss adds bitter fines.',
    thermalLossF: 2.2,
    cupPresets: [
      { label: 'Concentrate (100g)', waterG: 100 },
      { label: 'Standard (218g)', waterG: 218 },
      { label: 'Full Chamber (245g)', waterG: 245 },
    ],
    character: 'Punchy, syrupy-sweet, clean, and versatile from crisp filter to espresso-style.',
    pros: ['2-minute brew & 10-second cleanup', 'Nearly indestructible', 'Huge recipe range'],
    cons: ['Single-cup chamber volume (~250g max without bypass)'],
    gearNeeded: ['AeroPress', 'AeroPress micro-paper filters', 'Kettle', 'Scale'],
  },

  press: {
    id: 'press',
    name: 'French Press',
    shortName: 'French Press',
    legacyDisplayNames: ['French press', 'French Press', 'Plunger'],
    category: 'immersion',
    extractionPhysics: 'immersion',
    supportsTechniques: ['standard', 'iceafter'],
    defaultRatio: 14.0,
    minRatio: 12.0,
    maxRatio: 15.5,
    defaultDoseG: 24,
    defaultWaterG: 336,
    defaultTempF: 203,
    defaultGrindUm: 920,
    grindRangeUm: [720, 1150],
    defaultBrewTimeS: 420,
    retentionRatio: 2.1,
    filterMedium: 'metal_mesh',
    targetTdsRangePct: [1.32, 1.6],
    targetEyRangePct: [18.5, 21.5],
    vesselGeometryKey: 'french_press',
    description: 'Classic full-immersion carafe with metal mesh filter for rich body and lush oils.',
    scienceNote: 'Per Liang et al. (2021), full immersion asymptotically approaches equilibrium concentration; using a tighter ~1:14 ratio + crust break & settling yields rich sweetness without over-extraction.',
    thermalLossF: 4.0,
    cupPresets: [
      { label: '1 Mug (280g)', waterG: 280 },
      { label: 'Classic (340g)', waterG: 340 },
      { label: 'Carafe (600g)', waterG: 600 },
    ],
    character: 'Full-bodied, textured, rich chocolate/fruit mouthfeel with aromatic coffee oils.',
    pros: ['Zero paper filters needed', 'Rich mouthfeel', 'Effortless to scale up'],
    cons: ['Natural silt if plunged aggressively or poured to the last drop'],
    gearNeeded: ['French Press carafe', 'Spoon for crust break', 'Kettle', 'Scale'],
  },

  moka: {
    id: 'moka',
    name: 'Moka Pot',
    shortName: 'Moka Pot',
    legacyDisplayNames: ['Moka pot', 'Moka Pot', 'Bialetti', 'Stovetop'],
    category: 'pressure',
    extractionPhysics: 'pressure',
    supportsTechniques: ['standard', 'iceafter'],
    defaultRatio: 8.5,
    minRatio: 7.0,
    maxRatio: 10.5,
    defaultDoseG: 18,
    defaultWaterG: 153,
    defaultTempF: 198,
    defaultGrindUm: 565,
    grindRangeUm: [490, 650],
    defaultBrewTimeS: 150,
    retentionRatio: 1.9,
    filterMedium: 'metal_mesh',
    targetTdsRangePct: [2.8, 4.5],
    targetEyRangePct: [18.0, 21.0],
    vesselGeometryKey: 'moka_pot',
    description: 'Iconic octagonal Italian stovetop brewer producing syrupy, bold ~1.5-bar coffee.',
    scienceNote: 'Pre-heating boiler water avoids roasting the grounds in the basket; cooling the base before the violent steam-sputter phase prevents high-temp bitter tails.',
    thermalLossF: 0.0,
    cupPresets: [
      { label: '3-Cup (150g)', waterG: 150 },
      { label: '6-Cup (270g)', waterG: 270 },
    ],
    character: 'Bold, syrupy, espresso-adjacent cup that shines black or with steamed milk.',
    pros: ['Rich concentrated brew without an espresso machine', 'Iconic ritual'],
    cons: ['Burns easily if left sputtering on high heat'],
    gearNeeded: ['Moka pot', 'Pre-boiled kettle water', 'Stove', 'Cool towel for stopping extraction'],
  },

  turkish: {
    id: 'turkish',
    name: 'Turkish / Cezve',
    shortName: 'Turkish',
    legacyDisplayNames: ['Turkish', 'Cezve', 'Ibrik', 'Turkish coffee'],
    category: 'immersion',
    extractionPhysics: 'immersion',
    supportsTechniques: ['standard'],
    defaultRatio: 9.5,
    minRatio: 8.0,
    maxRatio: 11.5,
    defaultDoseG: 10,
    defaultWaterG: 95,
    defaultTempF: 196,
    defaultGrindUm: 165,
    grindRangeUm: [110, 230],
    defaultBrewTimeS: 150,
    retentionRatio: 1.5,
    filterMedium: 'none',
    targetTdsRangePct: [2.0, 3.2],
    targetEyRangePct: [19.0, 23.0],
    vesselGeometryKey: 'turkish_cezve',
    description: 'Centuries-old unfiltered copper/brass pot brewing powder-fine grounds into velvety foam.',
    scienceNote: 'Ultra-high surface area (~165 µm powder) reaches high extraction rapidly before boiling; pulling just below 94°C preserves aromatic crema foam without boiling bitterness.',
    thermalLossF: 0.0,
    cupPresets: [
      { label: '1 Demitasse (85g)', waterG: 85 },
      { label: 'Single (95g)', waterG: 95 },
      { label: '2 Cups (180g)', waterG: 180 },
    ],
    character: 'Velvety, intensely aromatic, lingering syrupy body with plush top foam.',
    pros: ['Unrivaled aroma intensity', 'Rich cultural craft', 'Only needs a cezve'],
    cons: ['Requires a grinder capable of powder-fine (<200 µm) grinds', 'Unfiltered grounds settle in cup'],
    gearNeeded: ['Cezve / Ibrik pot', 'Low-flame heat source', 'Demitasse cup', 'Powder-capable grinder'],
  },

  phin: {
    id: 'phin',
    name: 'Vietnamese Phin',
    shortName: 'Phin',
    legacyDisplayNames: ['Vietnamese Phin', 'Phin'],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'flash', 'iceafter'],
    defaultRatio: 6.5,
    minRatio: 5.0,
    maxRatio: 9.0,
    defaultDoseG: 20,
    defaultWaterG: 130,
    defaultTempF: 203,
    defaultGrindUm: 470,
    grindRangeUm: [360, 600],
    defaultBrewTimeS: 300,
    retentionRatio: 1.95,
    filterMedium: 'metal_mesh',
    targetTdsRangePct: [2.6, 4.2],
    targetEyRangePct: [17.0, 20.0],
    vesselGeometryKey: 'vietnamese_phin',
    description: 'Slow-drip metal filter chamber producing dense, bittersweet concentrate perfect hot or over condensed milk & ice.',
    scienceNote: 'Gravity-weighted perforated filter screen slows Darcy percolation to ~1 drop/second, generating high TDS (~3.2%) over a 4–6 minute drip without external pressure.',
    thermalLossF: 5.0,
    cupPresets: [
      { label: 'Concentrate (110g)', waterG: 110 },
      { label: 'Standard (130g)', waterG: 130 },
      { label: 'Long Black (170g)', waterG: 170 },
    ],
    character: 'Dense, syrupy, bold chocolate & caramel concentrate built for sipping or Cà Phê Sữa Đá.',
    pros: ['Zero paper filters', 'Ultra-durable travel brewer', 'Phenomenal with condensed milk & ice'],
    cons: ['Slow 5-minute drip stalls easily if ground too fine or pressed too hard'],
    gearNeeded: ['Vietnamese Phin filter', 'Heatproof glass/mug', 'Kettle', 'Scale'],
  },

  espresso: {
    id: 'espresso',
    name: 'Espresso',
    shortName: 'Espresso',
    legacyDisplayNames: ['Espresso', '9-bar Espresso'],
    category: 'pressure',
    extractionPhysics: 'pressure',
    supportsTechniques: ['standard', 'iceafter'],
    defaultRatio: 2.0,
    minRatio: 1.5,
    maxRatio: 3.2,
    defaultDoseG: 18,
    defaultWaterG: 36, // Target beverage output on scale (1:2 yield)
    defaultTempF: 200,
    defaultGrindUm: 250,
    grindRangeUm: [180, 340],
    defaultBrewTimeS: 29,
    retentionRatio: 1.85,
    filterMedium: 'pressurized_basket',
    targetTdsRangePct: [8.0, 12.0],
    targetEyRangePct: [18.5, 22.0],
    vesselGeometryKey: 'espresso_portafilter',
    description: 'High-pressure (~9 bar) percolation extracting rich crema, syrupy texture, and intense flavor in ~28 seconds.',
    scienceNote: 'High hydraulic pressure forces water through a fine compacted puck; per Cameron/Hendon (2020), slightly coarser grinds (~250–280 µm) often increase EY by eliminating channeling clogs.',
    thermalLossF: 0.0,
    cupPresets: [
      { label: 'Ristretto (27g out)', waterG: 27 },
      { label: 'Double 1:2 (36g out)', waterG: 36 },
      { label: 'Lungo 1:2.5 (45g out)', waterG: 45 },
    ],
    character: 'Intense, tactile, velvety crema-crowned shot with explosive sweetness when dialed.',
    pros: ['Unmatched texture & concentration', 'Foundation for milk drinks & iced Americanos'],
    cons: ['Requires espresso-capable stepless/fine-step grinder and careful puck prep'],
    gearNeeded: ['Espresso machine', 'Tamper & WDT tool', 'Espresso grinder', '0.1g shot scale'],
  },

  drip: {
    id: 'drip',
    name: 'Auto Drip Machine',
    shortName: 'Drip',
    legacyDisplayNames: ['Drip machine', 'Auto drip', 'Batch brewer', 'Moccamaster'],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'flash', 'iceafter'],
    defaultRatio: 16.2,
    minRatio: 14.5,
    maxRatio: 17.8,
    defaultDoseG: 35,
    defaultWaterG: 567,
    defaultTempF: 202,
    defaultGrindUm: 770,
    grindRangeUm: [600, 960],
    defaultBrewTimeS: 285,
    retentionRatio: 2.0,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [1.22, 1.48],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'drip_brewer',
    description: 'Automated batch percolation built for effortless morning carafes with SCA-grade thermal stability.',
    scienceNote: 'Deeper coffee beds in batch baskets increase hydraulic resistance and thermal mass, requiring a coarser grind (~750–850 µm) to hit the 4–5 minute target window.',
    thermalLossF: 2.0,
    cupPresets: [
      { label: 'Half Carafe (500g)', waterG: 500 },
      { label: '4 Cups (600g)', waterG: 600 },
      { label: 'Full Pot (1000g)', waterG: 1000 },
    ],
    character: 'Smooth, balanced, crowd-pleasing filter coffee on autopilot.',
    pros: ['Hands-free morning brewing', 'Easy multi-cup batches', 'Great thermal retention'],
    cons: ['Less manual bloom control than hand pour-over'],
    gearNeeded: ['Drip coffee maker', 'Basket or #4 cone paper filters', 'Scale'],
  },

  cold: {
    id: 'cold',
    name: 'Cold Brew',
    shortName: 'Cold Brew',
    legacyDisplayNames: ['Cold brew', 'Cold Brew', 'Toddy'],
    category: 'cold',
    extractionPhysics: 'immersion',
    supportsTechniques: ['standard'],
    defaultRatio: 8.0,
    minRatio: 5.0,
    maxRatio: 12.0,
    defaultDoseG: 60,
    defaultWaterG: 480,
    defaultTempF: 68,
    defaultGrindUm: 1080,
    grindRangeUm: [880, 1400],
    defaultBrewTimeS: 54000, // 15 hours
    retentionRatio: 2.1,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [2.2, 3.6],
    targetEyRangePct: [17.5, 21.5],
    vesselGeometryKey: 'cold_brew_jar',
    description: 'Slow 14–16 hour ambient/cold immersion producing silky, low-acid chocolate-forward concentrate.',
    scienceNote: 'Low water temperature drastically reduces extraction rates of volatile sour acids and bitter lactones while slowly diffusing sweet Maillard compounds over 14–16h.',
    thermalLossF: 0.0,
    cupPresets: [
      { label: 'Small Batch (480g)', waterG: 480 },
      { label: 'Pitcher (800g)', waterG: 800 },
      { label: 'Week Supply (1200g)', waterG: 1200 },
    ],
    character: 'Velvety, sweet, low perceived acidity, ready to dilute 1:1 over ice or milk.',
    pros: ['Stays smooth in fridge for 5–7 days', 'Zero heat required', 'Ultra-forgiving'],
    cons: ['Requires overnight steeping (14–16 hours)', 'Mutes delicate florals compared to Flash Iced'],
    gearNeeded: ['Steeping pitcher/jar', 'Fine mesh + paper filter for clean decant', 'Scale'],
  },

  xbloom: {
    id: 'xbloom',
    name: 'xBloom Studio',
    shortName: 'xBloom',
    legacyDisplayNames: [
      'xBloom Studio',
      'xBloom',
      'xBloom Original',
      'Omni Dripper 2',
    ],
    category: 'percolation',
    extractionPhysics: 'percolation',
    supportsTechniques: ['standard', 'pulse', 'flash', 'iceafter'],
    defaultRatio: 16.0,
    minRatio: 13.5,
    maxRatio: 18.5,
    defaultDoseG: 15,
    defaultWaterG: 240,
    minDoseG: 8,
    maxDoseG: 25,
    minWaterG: 120,
    maxWaterG: 380,
    usesGooseneckKettle: false,
    supportsIcedFlashBrew: true,
    supportsPulse46: true,
    supportedFilters: [
      'paper_flat',
      'paper_fast',
      'paper_cone',
      'cloth',
      'metal_mesh',
    ],
    defaultTempF: 200,
    defaultGrindUm: 660,
    grindRangeUm: [480, 860],
    defaultBrewTimeS: 190,
    retentionRatio: 2.0,
    filterMedium: 'paper_flat',
    targetTdsRangePct: [1.25, 1.5],
    targetEyRangePct: [19.0, 22.0],
    vesselGeometryKey: 'xbloom_studio',
    description:
      'Integrated 48mm variable-RPM grinder, inline instant-heater kinematic spout, and Omni Dripper 2 cradle.',
    scienceNote:
      'Programmed 3.0–3.5 mL/s spiral/circular/center nozzle trajectories and 60–120 RPM burr shear remove manual pour variance while flat-bottom filtration maximizes extraction uniformity.',
    thermalLossF: 2.2,
    cupPresets: [
      { label: 'xPod 14g (224g)', waterG: 224 },
      { label: 'Omni 15g (240g)', waterG: 240 },
      { label: 'Mug 18g (288g)', waterG: 288 },
      { label: 'Large (360g)', waterG: 360 },
    ],
    character:
      'Precision-repeatable, sweet, high-clarity flat-bottom percolation with zero gooseneck variance.',
    pros: [
      'Built-in 80-step 60–120 RPM grinder & scale',
      'NFC card & Bluetooth stage automation',
      'Supports Samo RT bloom & thermal step-downs',
    ],
    cons: ['Single-cup 8–25g dripper cradle capacity (~380 mL max hot water)'],
    gearNeeded: [
      'xBloom Studio or Original',
      'Omni Dripper 2, xPod, or third-party cone',
      '155 flat-bottom or cone paper filters',
    ],
  },
};

export const BREW_METHOD_LIST: readonly BrewMethodRichInfo[] =
  ALL_BREW_METHOD_IDS.map((id) => BREW_METHODS[id]);

export function getBrewMethod(id: BrewMethodId): BrewMethodRichInfo {
  return BREW_METHODS[id];
}

export function isSupportedBrewMethodId(
  id: LegacyRecordMethodId | string,
): id is BrewMethodId {
  return Object.prototype.hasOwnProperty.call(BREW_METHODS, id);
}

export interface MethodWaterPreset {
  grams: number;
  label: string;
}

export interface MethodWaterBounds {
  minG: number;
  maxG: number;
  stepG: number;
  defaultG: number;
  label: string;
  presets: readonly MethodWaterPreset[];
}

const FILTER_WATER_PRESETS: readonly MethodWaterPreset[] = [
  { grams: 200, label: '200g Solo' },
  { grams: 250, label: '250g Cup' },
  { grams: 350, label: '350g Mug' },
  { grams: 500, label: '500g Carafe' },
];

/**
 * Method-aware water/yield bounds and presets for all 14 brew methods (BT-047).
 * Prevents filter-scale water values (e.g. 250g V60) from bleeding into Espresso
 * or concentrated brewers (Turkish, Phin, Moka) and vice versa.
 */
export function getMethodWaterBounds(methodId: BrewMethodId): MethodWaterBounds {
  switch (methodId) {
    case 'espresso':
      return {
        minG: 18,
        maxG: 90,
        stepG: 2,
        defaultG: 36,
        label: 'Target Yield (Espresso Out)',
        presets: [
          { grams: 24, label: '24g Ristretto' },
          { grams: 36, label: '36g Double' },
          { grams: 45, label: '45g Lungo' },
          { grams: 54, label: '54g Triple' },
        ],
      };
    case 'turkish':
      return {
        minG: 60,
        maxG: 240,
        stepG: 5,
        defaultG: 95,
        label: 'Brew Size (Total Water)',
        presets: [
          { grams: 70, label: '70g Solo' },
          { grams: 95, label: '95g Classic' },
          { grams: 140, label: '140g Double' },
          { grams: 190, label: '190g Cezve' },
        ],
      };
    case 'phin':
      return {
        minG: 80,
        maxG: 260,
        stepG: 10,
        defaultG: 130,
        label: 'Brew Size (Total Water)',
        presets: [
          { grams: 90, label: '90g Solo' },
          { grams: 130, label: '130g Classic' },
          { grams: 180, label: '180g Tall' },
          { grams: 240, label: '240g Iced' },
        ],
      };
    case 'moka':
      return {
        minG: 90,
        maxG: 450,
        stepG: 15,
        defaultG: 153,
        label: 'Moka Pot Water',
        presets: [
          { grams: 100, label: '100g 2-Cup' },
          { grams: 150, label: '150g 3-Cup' },
          { grams: 300, label: '300g 6-Cup' },
          { grams: 420, label: '420g 9-Cup' },
        ],
      };
    case 'xbloom':
      return {
        minG: 120,
        maxG: 380,
        stepG: 10,
        defaultG: 240,
        label: 'xBloom Pour Volume (Total Water)',
        presets: [
          { grams: 192, label: '192g xPod 12g' },
          { grams: 240, label: '240g Omni 15g' },
          { grams: 288, label: '288g Mug 18g' },
          { grams: 360, label: '360g Max' },
        ],
      };
    case 'cold':
      return {
        minG: 250,
        maxG: 1500,
        stepG: 50,
        defaultG: 480,
        label: 'Cold Brew Batch',
        presets: [
          { grams: 480, label: '480g Pitcher' },
          { grams: 750, label: '750g Carafe' },
          { grams: 1000, label: '1L Batch' },
          { grams: 1500, label: '1.5L Batch' },
        ],
      };
    default: {
      const method = BREW_METHODS[methodId];
      return {
        minG: 150,
        maxG: 1000,
        stepG: 25,
        defaultG: method.defaultWaterG,
        label: 'Brew Size (Total Water)',
        presets: FILTER_WATER_PRESETS,
      };
    }
  }
}
