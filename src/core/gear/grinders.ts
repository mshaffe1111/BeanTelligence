/**
 * Universal 29-Grinder Calibrated Catalog (27 Named Grinders + Generic Burr/Blade)
 * with Piecewise-Linear Micron <-> Click/Dial Mapping, Real Physical Dial Notation
 * (Timemore S3 `0.0–9.0` ring, Fellow Ode Gen 2 & OXO `.0/.1/.2` detents),
 * Per-User Calibration Offsets, and DiFluid Omni Optical D50 Prediction.
 *
 * Benchmarked against official manufacturer charts & Honest Coffee Guide datasets.
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  GrinderProfile,
  OmniParticleCalibration,
  UserGrinderCalibration,
} from '../contracts';
import { normalizeCoffeeSearchText } from '../storage/schema';

export const GRINDER_PROFILES: readonly GrinderProfile[] = [
  {
    id: 'timemore-s3',
    name: 'Timemore Chestnut S3',
    brand: 'Timemore',
    aliases: ['timemore s3', 'chestnut s3', 's3'],
    burrType: 'conical_hand',
    burrSizeMm: 42,
    scaleUnit: 'clicks',
    minSetting: 0,
    maxSetting: 90,
    stepSize: 1,
    umPerStep: 11,
    minUm: 150,
    maxUm: 1150,
    // Calibrated to S3 external numbered ring (0.0–9.0, 90 clicks @ 0.015mm/click):
    // Espresso 0.5-1.5 (filter-focused), AeroPress 3.2-4.0, Moka 4.0-5.0,
    // Clever 4.4-5.2, V60 5.0-6.5, Chemex 6.5-7.5, French Press 8.0-9.0
    anchors: [
      { setting: 5, microns: 165, label: 'Turkish' },
      { setting: 15, microns: 250, label: 'Espresso' },
      { setting: 39, microns: 450, label: 'Fine / Concentrate' },
      { setting: 40, microns: 500, label: 'AeroPress' },
      { setting: 45, microns: 565, label: 'Moka Pot' },
      { setting: 48, microns: 615, label: 'Clever / Fine Pour-Over' },
      { setting: 54, microns: 660, label: 'V60 / Pour-Over' },
      { setting: 68, microns: 770, label: 'Chemex / Drip' },
      { setting: 84, microns: 920, label: 'French Press' },
      { setting: 90, microns: 1080, label: 'Cold Brew' },
    ],
    finesFactor: 0.96,
    settingTemplate: 'Dial {d} ({v} clicks)',
    dialNotation: 'tenth_dial',
    notes: '0.015mm external ring numbered 0.0–9.0 (90 clicks/rev). S2C890 burrs excel at high-clarity filter; Espresso (0.0–1.5) is tight and filter-optimized.',
  },
  {
    id: 'timemore-c3s',
    name: 'Timemore Chestnut C3S',
    brand: 'Timemore',
    aliases: ['timemore c3s', 'c3s', 'timemore c3', 'chestnut c3'],
    burrType: 'conical_hand',
    burrSizeMm: 38,
    scaleUnit: 'clicks',
    minSetting: 6,
    maxSetting: 30,
    stepSize: 1,
    umPerStep: 36,
    minUm: 220,
    maxUm: 1180,
    // Official Timemore C3S chart: Esp 6-10, Moka/Aero 11-15, V60 15-18, FP 22-25, Cold 25-28
    anchors: [
      { setting: 7, microns: 250 },
      { setting: 11, microns: 420 },
      { setting: 13, microns: 500 },
      { setting: 16, microns: 660 },
      { setting: 19, microns: 780 },
      { setting: 23, microns: 920 },
      { setting: 27, microns: 1120 },
    ],
    finesFactor: 1.02,
    settingTemplate: 'Click {v}',
    notes: 'Stay at or above Click 6 to protect burrs; above Click 28 the adjustment nut can loosen.',
  },
  {
    id: 'timemore-c3esp',
    name: 'Timemore Chestnut C3 ESP',
    brand: 'Timemore',
    aliases: ['c3 esp', 'timemore c3 esp', 'c3esp'],
    burrType: 'conical_hand',
    burrSizeMm: 38,
    scaleUnit: 'clicks',
    minSetting: 15,
    maxSetting: 84,
    stepSize: 1,
    umPerStep: 15,
    minUm: 180,
    maxUm: 1180,
    // Official C3 ESP (30 clicks/rev, 0.0233mm/click): Esp 24-32 (0.8-1.1 rev), V60 45-57 (1.5-1.9 rev), FP 60-69 (2.0-2.3 rev)
    anchors: [
      { setting: 24, microns: 250 },
      { setting: 36, microns: 420 },
      { setting: 44, microns: 520 },
      { setting: 51, microns: 660 },
      { setting: 58, microns: 780 },
      { setting: 64, microns: 920 },
      { setting: 74, microns: 1100 },
    ],
    finesFactor: 1.0,
    settingTemplate: 'Click {v}',
    notes: '30 clicks per full rotation (0.0233mm/click) for fine espresso stepping.',
  },
  {
    id: 'timemore-c2',
    name: 'Timemore Chestnut C2',
    brand: 'Timemore',
    aliases: ['timemore c2', 'chestnut c2', 'c2'],
    burrType: 'conical_hand',
    burrSizeMm: 38,
    scaleUnit: 'clicks',
    minSetting: 6,
    maxSetting: 36,
    stepSize: 1,
    umPerStep: 32,
    minUm: 240,
    maxUm: 1220,
    anchors: [
      { setting: 8, microns: 270 },
      { setting: 13, microns: 430 },
      { setting: 16, microns: 520 },
      { setting: 20, microns: 660 },
      { setting: 24, microns: 790 },
      { setting: 28, microns: 940 },
      { setting: 34, microns: 1140 },
    ],
    finesFactor: 1.06,
    settingTemplate: 'Click {v}',
  },
  {
    id: 'comandante-c40',
    name: 'Comandante C40 MK4',
    brand: 'Comandante',
    aliases: ['comandante', 'c40', 'comandante c40', 'c40 mk3', 'c40 mk4'],
    burrType: 'conical_hand',
    burrSizeMm: 39,
    scaleUnit: 'clicks',
    minSetting: 4,
    maxSetting: 45,
    stepSize: 1,
    umPerStep: 30,
    minUm: 120,
    maxUm: 1350,
    // Standard published Nitro Blade ~30 um/click calibration (Click 4 = ~120 um, 4 safe clicks above zero)
    anchors: [
      { setting: 4, microns: 120, label: 'Extra-Fine Turkish' },
      { setting: 5, microns: 165, label: 'Turkish' },
      { setting: 9, microns: 255, label: 'Espresso' },
      { setting: 14, microns: 410, label: 'Moka' },
      { setting: 17, microns: 500, label: 'AeroPress' },
      { setting: 22, microns: 660, label: 'V60' },
      { setting: 26, microns: 780, label: 'Chemex / Drip' },
      { setting: 31, microns: 930, label: 'French Press' },
      { setting: 37, microns: 1110, label: 'Cold Brew' },
    ],
    finesFactor: 0.92,
    settingTemplate: 'Click {v}',
    notes: 'Gold-standard 30µm/click Nitro Blade hand grinder.',
  },
  {
    id: '1zpresso-jx-pro',
    name: '1Zpresso JX-Pro',
    brand: '1Zpresso',
    aliases: ['jx-pro', 'jx pro', '1zpresso jx', 'jx-pro s'],
    burrType: 'conical_hand',
    burrSizeMm: 48,
    scaleUnit: 'clicks',
    minSetting: 15,
    maxSetting: 200,
    stepSize: 1,
    umPerStep: 6.5,
    minUm: 150,
    maxUm: 1300,
    // Official 1Zpresso JX-Pro (40 clicks/rev, 12.5um/click): Esp 56-68 (1.4-1.7 rev), V60 128-145 (3.2-3.6 rev), FP 165-185 (4.1-4.6 rev)
    anchors: [
      { setting: 32, microns: 165 },
      { setting: 60, microns: 250 },
      { setting: 96, microns: 450 },
      { setting: 112, microns: 520 },
      { setting: 136, microns: 660 },
      { setting: 154, microns: 780 },
      { setting: 176, microns: 920 },
      { setting: 194, microns: 1120 },
    ],
    finesFactor: 0.97,
    settingTemplate: 'Click {v}',
    notes: '40 clicks/rotation (12.5µm vertical burr travel per click; 136 clicks = 3.4 rotations).',
  },
  {
    id: '1zpresso-j-max',
    name: '1Zpresso J-Max / J-Ultra',
    brand: '1Zpresso',
    aliases: ['j-max', 'j max', 'j-ultra', 'j ultra'],
    burrType: 'conical_hand',
    burrSizeMm: 48,
    scaleUnit: 'clicks',
    minSetting: 20,
    maxSetting: 360,
    stepSize: 1,
    umPerStep: 3.5,
    minUm: 140,
    maxUm: 1200,
    anchors: [
      { setting: 40, microns: 165 },
      { setting: 125, microns: 250 },
      { setting: 185, microns: 420 },
      { setting: 215, microns: 520 },
      { setting: 255, microns: 660 },
      { setting: 285, microns: 780 },
      { setting: 325, microns: 940 },
      { setting: 355, microns: 1100 },
    ],
    finesFactor: 1.0,
    settingTemplate: 'Click {v}',
    notes: '8.8µm ultra-fine espresso step precision (90 clicks/rotation).',
  },
  {
    id: '1zpresso-k-ultra',
    name: '1Zpresso K-Ultra',
    brand: '1Zpresso',
    aliases: ['k-ultra', 'k ultra', 'k-max', 'k max', 'k-plus'],
    burrType: 'conical_hand',
    burrSizeMm: 48,
    scaleUnit: 'dial',
    minSetting: 1.0,
    maxSetting: 11.0,
    stepSize: 0.1,
    umPerStep: 13,
    minUm: 150,
    maxUm: 1250,
    // Official K-Ultra (100 clicks/rev, 20um/click): Esp 3.2-4.0, Aero 6.0-7.0, V60 7.5-8.5, FP 9.2-10.0
    anchors: [
      { setting: 1.8, microns: 165 },
      { setting: 3.5, microns: 250 },
      { setting: 5.5, microns: 450 },
      { setting: 6.4, microns: 520 },
      { setting: 7.8, microns: 660 },
      { setting: 8.6, microns: 780 },
      { setting: 9.5, microns: 920 },
      { setting: 10.4, microns: 1120 },
    ],
    finesFactor: 0.91,
    settingTemplate: 'Dial {v}',
    notes: 'Heptagonal 48mm burr; 20µm per click (10 clicks per numbered unit, 100 clicks/rotation).',
  },
  {
    id: '1zpresso-q2',
    name: '1Zpresso Q2 S',
    brand: '1Zpresso',
    aliases: ['q2', 'q2 s', 'q air', '1zpresso q'],
    burrType: 'conical_hand',
    burrSizeMm: 38,
    scaleUnit: 'clicks',
    minSetting: 8,
    maxSetting: 60,
    stepSize: 1,
    umPerStep: 20,
    minUm: 180,
    maxUm: 1180,
    anchors: [
      { setting: 10, microns: 200 },
      { setting: 15, microns: 270 },
      { setting: 24, microns: 430 },
      { setting: 30, microns: 520 },
      { setting: 39, microns: 660 },
      { setting: 45, microns: 780 },
      { setting: 52, microns: 930 },
      { setting: 59, microns: 1100 },
    ],
    finesFactor: 0.95,
    settingTemplate: 'Click {v}',
  },
  {
    id: 'baratza-encore',
    name: 'Baratza Encore',
    brand: 'Baratza',
    aliases: ['encore', 'baratza encore'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 40,
    stepSize: 1,
    umPerStep: 28,
    minUm: 240,
    maxUm: 1300,
    // Official Baratza Encore (original filter grinder): Esp ~8 (filter-focused), Moka/Aero 12-14, V60 15-20, FP 28, Cold 34
    anchors: [
      { setting: 1, microns: 170 },
      { setting: 8, microns: 250 },
      { setting: 11, microns: 420 },
      { setting: 13, microns: 510 },
      { setting: 17, microns: 660 },
      { setting: 21, microns: 780 },
      { setting: 28, microns: 920 },
      { setting: 35, microns: 1120 },
    ],
    finesFactor: 1.08,
    settingTemplate: 'Setting {v}',
    filterOnly: true,
    notes: 'Classic 40-step filter grinder; steps are wide for unpressurized 9-bar espresso (use Encore ESP for espresso).',
  },
  {
    id: 'baratza-encore-esp',
    name: 'Baratza Encore ESP',
    brand: 'Baratza',
    aliases: ['baratza encore esp', 'encore esp'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 40,
    stepSize: 1,
    umPerStep: 22,
    minUm: 180,
    maxUm: 1280,
    // Official Baratza Encore ESP dual-pitch scale: 1-20 micro espresso (Esp 15), 21-40 macro filter (V60 25, FP 32+)
    anchors: [
      { setting: 5, microns: 180, label: 'Turkish' },
      { setting: 15, microns: 250, label: 'Espresso' },
      { setting: 21, microns: 440, label: 'Fine Filter' },
      { setting: 23, microns: 520, label: 'AeroPress / Moka' },
      { setting: 25, microns: 660, label: 'V60 / Pour-Over' },
      { setting: 28, microns: 780, label: 'Chemex / Drip' },
      { setting: 32, microns: 920, label: 'French Press' },
      { setting: 37, microns: 1120, label: 'Cold Brew' },
    ],
    finesFactor: 0.99,
    settingTemplate: 'Setting {v}',
    notes: 'Dual-pitch M2 conical burrs: Settings 1–20 are high-resolution espresso micro-steps; Settings 21–40 are macro filter steps.',
  },
  {
    id: 'baratza-virtuoso-plus',
    name: 'Baratza Virtuoso+',
    brand: 'Baratza',
    aliases: ['virtuoso', 'virtuoso+', 'virtuoso plus'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 40,
    stepSize: 1,
    umPerStep: 27,
    minUm: 220,
    maxUm: 1280,
    anchors: [
      { setting: 4, microns: 250 },
      { setting: 10, microns: 410 },
      { setting: 13, microns: 510 },
      { setting: 17, microns: 660 },
      { setting: 21, microns: 780 },
      { setting: 28, microns: 940 },
      { setting: 34, microns: 1120 },
    ],
    finesFactor: 0.99,
    settingTemplate: 'Setting {v}',
    notes: 'M2 conical burrs deliver cleaner particle distribution than stock Encore.',
  },
  {
    id: 'baratza-sette-270',
    name: 'Baratza Sette 270',
    brand: 'Baratza',
    aliases: ['sette', 'sette 270', 'sette 270wi'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 31,
    stepSize: 1,
    umPerStep: 26,
    minUm: 160,
    maxUm: 980,
    anchors: [
      { setting: 3, microns: 175 },
      { setting: 8, microns: 250 },
      { setting: 15, microns: 420 },
      { setting: 19, microns: 520 },
      { setting: 24, microns: 660 },
      { setting: 28, microns: 800 },
      { setting: 31, microns: 940 },
    ],
    finesFactor: 1.03,
    settingTemplate: 'Macro {v}',
    notes: 'Espresso-focused; micro ring A–I gives stepless fine-tuning between macro steps.',
  },
  {
    id: 'fellow-ode-gen2',
    name: 'Fellow Ode Gen 2',
    brand: 'Fellow',
    aliases: ['ode gen 2', 'ode 2', 'fellow ode', 'ode'],
    burrType: 'flat_electric',
    burrSizeMm: 64,
    scaleUnit: 'dial',
    minSetting: 1,
    maxSetting: 11,
    stepSize: 0.1,
    umPerStep: 32,
    minUm: 280,
    maxUm: 1280,
    // Official Fellow Ode Gen 2 (31 physical detents: 1, 1.1, 1.2, ... 11):
    // V60 4.2-6.0 (5.0 midpoint), Chemex/Drip 6.2, French Press 9.0, Cold Brew 10-11; NOT espresso!
    anchors: [
      { setting: 1.0, microns: 300 },
      { setting: 2.1, microns: 430 },
      { setting: 3.1, microns: 520 },
      { setting: 5.0, microns: 660 },
      { setting: 6.2, microns: 780 },
      { setting: 9.0, microns: 920 },
      { setting: 10.1, microns: 1080 },
    ],
    finesFactor: 0.87,
    settingTemplate: 'Dial {v}',
    dialNotation: 'third_detent',
    filterOnly: true,
    notes: '64mm Gen 2 flat burrs with 31 detents (1, 1.1, 1.2 ... 11). Filter-only grinder: cannot grind true 9-bar espresso.',
  },
  {
    id: 'fellow-opus',
    name: 'Fellow Opus',
    brand: 'Fellow',
    aliases: ['opus', 'fellow opus'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'dial',
    minSetting: 1.0,
    maxSetting: 11.0,
    stepSize: 0.25,
    umPerStep: 25,
    minUm: 190,
    maxUm: 1220,
    anchors: [
      { setting: 1.5, microns: 220 },
      { setting: 2.5, microns: 270 },
      { setting: 4.0, microns: 420 },
      { setting: 5.0, microns: 520 },
      { setting: 6.25, microns: 660 },
      { setting: 7.5, microns: 780 },
      { setting: 9.0, microns: 940 },
      { setting: 10.5, microns: 1120 },
    ],
    finesFactor: 1.04,
    settingTemplate: 'Dial {v}',
  },
  {
    id: 'niche-zero',
    name: 'Niche Zero',
    brand: 'Niche',
    aliases: ['niche', 'niche zero'],
    burrType: 'conical_electric',
    burrSizeMm: 63,
    scaleUnit: 'dial',
    minSetting: 5,
    maxSetting: 65,
    stepSize: 1,
    umPerStep: 18,
    minUm: 170,
    maxUm: 1150,
    anchors: [
      { setting: 8, microns: 180 },
      { setting: 16, microns: 255 },
      { setting: 28, microns: 420 },
      { setting: 35, microns: 520 },
      { setting: 44, microns: 660 },
      { setting: 50, microns: 780 },
      { setting: 58, microns: 940 },
      { setting: 64, microns: 1100 },
    ],
    finesFactor: 1.03,
    settingTemplate: 'Dial {v}',
    notes: '63mm Mazzer Kony conical burrs delivering plush, syrupy body. Settings >50 wrap past the 50-mark calibration dot into the 2nd turn.',
  },
  {
    id: 'eureka-specialita',
    name: 'Eureka Mignon Specialita',
    brand: 'Eureka',
    aliases: ['specialita', 'eureka mignon', 'eureka specialita'],
    burrType: 'flat_electric',
    burrSizeMm: 55,
    scaleUnit: 'dial',
    minSetting: 0.5,
    maxSetting: 5.5,
    stepSize: 0.1,
    umPerStep: 20,
    minUm: 160,
    maxUm: 1100,
    anchors: [
      { setting: 0.8, microns: 175 },
      { setting: 1.5, microns: 250 },
      { setting: 2.5, microns: 420 },
      { setting: 3.1, microns: 520 },
      { setting: 3.8, microns: 660 },
      { setting: 4.4, microns: 780 },
      { setting: 5.0, microns: 940 },
      { setting: 5.5, microns: 1080 },
    ],
    finesFactor: 0.94,
    settingTemplate: 'Dial {v}',
  },
  {
    id: 'df64-gen2',
    name: 'DF64 Gen 2',
    brand: 'Turin / DF',
    aliases: ['df64', 'df64 gen 2', 'df64 gen2', 'turin df64'],
    burrType: 'flat_electric',
    burrSizeMm: 64,
    scaleUnit: 'dial',
    minSetting: 5,
    maxSetting: 90,
    stepSize: 1,
    umPerStep: 12,
    minUm: 150,
    maxUm: 1200,
    // Published stock-burr DF64 Gen 2 (0-90 dial): Esp 12-20, Aero 45-55, V60 62-72, FP 78-85
    anchors: [
      { setting: 7, microns: 165 },
      { setting: 15, microns: 250 },
      { setting: 36, microns: 440 },
      { setting: 48, microns: 520 },
      { setting: 64, microns: 660 },
      { setting: 72, microns: 780 },
      { setting: 80, microns: 920 },
      { setting: 88, microns: 1120 },
    ],
    finesFactor: 0.88,
    settingTemplate: 'Dial {v}',
    notes: '64mm flat DLC burrs with ionizer; unimodal profile highlights juicy acidity.',
  },
  {
    id: 'xbloom-omni',
    name: 'xBloom Studio / Omni Grinder (1-80)',
    brand: 'xBloom',
    aliases: [
      'xbloom',
      'xbloom omni',
      'xbloom studio',
      'xbloom grinder',
      'omni grinder',
    ],
    burrType: 'conical_electric',
    burrSizeMm: 48,
    scaleUnit: 'step',
    minSetting: 1,
    maxSetting: 80,
    stepSize: 1,
    umPerStep: 18.75,
    minUm: 180,
    maxUm: 1080,
    // Calibrated xBloom Studio 48mm conical burr steps (1-80 @ ~18.75 um/step; 60-120 RPM):
    // Step 1-15 Turkish/Espresso (180-280 um), Step 28-36 AeroPress/xPod Fine,
    // Step 42-52 Omni Dripper 2 / V60 (~620-720 um), Step 55-62 Chemex/Batch, Step 66-78 FP/Cold
    anchors: [
      { setting: 1, microns: 180, label: 'Extra-Fine / Turkish' },
      { setting: 11, microns: 250, label: 'Espresso' },
      { setting: 24, microns: 430, label: 'Moka / Concentrate' },
      { setting: 31, microns: 510, label: 'AeroPress / xPod Fine' },
      { setting: 46, microns: 660, label: 'Omni Dripper / V60' },
      { setting: 56, microns: 780, label: 'Chemex / Batch Drip' },
      { setting: 68, microns: 920, label: 'French Press' },
      { setting: 78, microns: 1080, label: 'Cold Brew' },
    ],
    finesFactor: 0.93,
    settingTemplate: 'Step {v}',
    notes: '48mm conical electric grinder on xBloom Studio with 80 electronic steps (~18.75 um/step) and 60-120 RPM variable motor speed.',
  },
  {
    id: 'philips-5500-ceramic',
    name: 'Philips 5500 12-Step Flat Ceramic',
    brand: 'Philips',
    aliases: [
      'philips 5500',
      'philips 5500 ceramic',
      'philips lattego grinder',
      'lattego ceramic',
      'hopper step',
    ],
    burrType: 'built_in',
    scaleUnit: 'step',
    minSetting: 1,
    maxSetting: 12,
    stepSize: 1,
    umPerStep: 30,
    minUm: 250,
    maxUm: 580,
    anchors: [
      { setting: 1, microns: 250, label: 'Finest Ristretto / Light Espresso' },
      { setting: 3, microns: 310, label: 'Fine Light-Medium Espresso' },
      { setting: 5, microns: 370, label: 'Balanced Espresso & LatteGo' },
      { setting: 7, microns: 430, label: 'Medium-Dark Espresso / Americano' },
      { setting: 9, microns: 490, label: 'Caffe Crema / Black Coffee' },
      { setting: 12, microns: 580, label: 'Coarsest Long Coffee / Travel Mug' },
    ],
    finesFactor: 1.02,
    settingTemplate: 'Hopper Step {v}',
    notes: 'Internal 12-step 100% flat ceramic burrs inside the Philips 5500 LatteGo hopper (~30 µm/step from 250 to 580 µm). Turn knob ONLY while actively grinding, 1 step at a time, and allow 3-5 SAS shots to settle.',
  },
  {
    id: 'kinu-m47',
    name: 'Kinu M47',
    brand: 'Kinu',
    aliases: ['kinu', 'm47', 'kinu m47', 'm47 simplicity', 'm47 phoenix'],
    burrType: 'conical_hand',
    burrSizeMm: 47,
    scaleUnit: 'dial',
    minSetting: 0.5,
    maxSetting: 5.5,
    stepSize: 0.1,
    umPerStep: 20,
    minUm: 150,
    maxUm: 1200,
    anchors: [
      { setting: 0.8, microns: 170 },
      { setting: 1.5, microns: 250 },
      { setting: 2.5, microns: 420 },
      { setting: 3.0, microns: 520 },
      { setting: 3.7, microns: 660 },
      { setting: 4.3, microns: 780 },
      { setting: 4.9, microns: 940 },
      { setting: 5.4, microns: 1120 },
    ],
    finesFactor: 0.98,
    settingTemplate: 'Rev {v}',
  },
  {
    id: 'kingrinder-k4',
    name: 'KINGrinder K4',
    brand: 'KINGrinder',
    aliases: ['kingrinder k4', 'k4'],
    burrType: 'conical_hand',
    burrSizeMm: 48,
    scaleUnit: 'clicks',
    minSetting: 20,
    maxSetting: 190,
    stepSize: 1,
    umPerStep: 7.5,
    minUm: 150,
    maxUm: 1250,
    // Official KINGrinder K4 manual (60 clicks/rev, 16um/click): Esp 50-60, Aero/Moka 60-90, V60 80-100, FP ~140
    anchors: [
      { setting: 30, microns: 165 },
      { setting: 52, microns: 250 },
      { setting: 72, microns: 480 },
      { setting: 92, microns: 660 },
      { setting: 112, microns: 780 },
      { setting: 140, microns: 920 },
      { setting: 168, microns: 1100 },
    ],
    finesFactor: 0.97,
    settingTemplate: 'Click {v}',
    notes: '60 clicks/rotation (16µm/click); titanium-coated 48mm burrs tailored for syrupy espresso & medium roasts.',
  },
  {
    id: 'kingrinder-k6',
    name: 'KINGrinder K6',
    brand: 'KINGrinder',
    aliases: ['kingrinder k6', 'k6'],
    burrType: 'conical_hand',
    burrSizeMm: 48,
    scaleUnit: 'clicks',
    minSetting: 20,
    maxSetting: 190,
    stepSize: 1,
    umPerStep: 7.5,
    minUm: 150,
    maxUm: 1250,
    // Official KINGrinder K6 manual (60 clicks/rev, 16um/click): Esp 40-60, Aero/Moka 60-80, V60 80-100, FP ~140
    anchors: [
      { setting: 28, microns: 165 },
      { setting: 48, microns: 250 },
      { setting: 70, microns: 480 },
      { setting: 92, microns: 660 },
      { setting: 112, microns: 780 },
      { setting: 140, microns: 920 },
      { setting: 168, microns: 1100 },
    ],
    finesFactor: 0.91,
    settingTemplate: 'Click {v}',
    notes: '60 clicks/rotation (16µm/click); heptagonal 48mm burrs prized for clean pour-over clarity and espresso.',
  },
  {
    id: 'hario-skerton-pro',
    name: 'Hario Skerton Pro',
    brand: 'Hario',
    aliases: ['skerton', 'skerton pro', 'hario skerton'],
    burrType: 'conical_hand',
    burrSizeMm: 36,
    scaleUnit: 'clicks',
    minSetting: 1,
    maxSetting: 20,
    stepSize: 1,
    umPerStep: 55,
    minUm: 280,
    maxUm: 1320,
    anchors: [
      { setting: 2, microns: 320 },
      { setting: 5, microns: 480 },
      { setting: 8, microns: 660 },
      { setting: 11, microns: 800 },
      { setting: 14, microns: 960 },
      { setting: 18, microns: 1160 },
    ],
    finesFactor: 1.18,
    settingTemplate: 'Click {v}',
    filterOnly: true,
    notes: 'Entry ceramic burr hand mill with wide stepping (filter-only); shaft play prevents uniform 9-bar espresso or Turkish.',
  },
  {
    id: 'hario-mss1dtb',
    name: 'Hario Mini-Slim+ (MSS-1DTB)',
    brand: 'Hario',
    aliases: ['hario mini', 'mini slim', 'mss-1dtb', 'mss1dtb'],
    burrType: 'conical_hand',
    burrSizeMm: 34,
    scaleUnit: 'clicks',
    minSetting: 2,
    maxSetting: 24,
    stepSize: 1,
    umPerStep: 48,
    minUm: 280,
    maxUm: 1320,
    anchors: [
      { setting: 3, microns: 320 },
      { setting: 7, microns: 500 },
      { setting: 10, microns: 660 },
      { setting: 13, microns: 800 },
      { setting: 16, microns: 950 },
      { setting: 20, microns: 1150 },
    ],
    finesFactor: 1.16,
    settingTemplate: 'Click {v}',
    filterOnly: true,
    notes: 'Compact entry ceramic burr hand mill (filter-only); wide click gaps cannot dial in true 9-bar espresso or Turkish.',
  },
  {
    id: 'kalita-kh3',
    name: 'Kalita KH-3 Hand Mill',
    brand: 'Kalita',
    aliases: ['kalita kh-3', 'kh-3', 'kh3', 'kalita hand mill'],
    burrType: 'conical_hand',
    burrSizeMm: 38,
    scaleUnit: 'step',
    minSetting: 1,
    maxSetting: 16,
    stepSize: 1,
    umPerStep: 65,
    minUm: 300,
    maxUm: 1300,
    anchors: [
      { setting: 2, microns: 360 },
      { setting: 5, microns: 520 },
      { setting: 7, microns: 660 },
      { setting: 9, microns: 790 },
      { setting: 12, microns: 960 },
      { setting: 15, microns: 1150 },
    ],
    finesFactor: 1.15,
    settingTemplate: 'Notch {v}',
    filterOnly: true,
    notes: 'Traditional cast-iron hand mill (filter-only); coarse notch spacing cannot dial in true espresso or Turkish.',
  },
  {
    id: 'breville-smart-grinder-pro',
    name: 'Breville Smart Grinder Pro',
    brand: 'Breville',
    aliases: ['smart grinder pro', 'sgp', 'breville sgp', 'sage smart grinder'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 60,
    stepSize: 1,
    umPerStep: 19,
    minUm: 200,
    maxUm: 1280,
    anchors: [
      { setting: 8, microns: 250 },
      { setting: 20, microns: 420 },
      { setting: 28, microns: 520 },
      { setting: 38, microns: 660 },
      { setting: 46, microns: 790 },
      { setting: 54, microns: 940 },
      { setting: 60, microns: 1120 },
    ],
    finesFactor: 1.07,
    settingTemplate: 'Grind {v}',
  },
  {
    id: 'oxo-brew-conical',
    name: 'OXO Brew Conical Burr Grinder',
    brand: 'OXO',
    aliases: ['oxo', 'oxo brew', 'oxo conical'],
    burrType: 'conical_electric',
    burrSizeMm: 40,
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 15,
    stepSize: 0.1,
    umPerStep: 25,
    minUm: 280,
    maxUm: 1280,
    anchors: [
      { setting: 2.0, microns: 320 },
      { setting: 4.2, microns: 480 },
      { setting: 6.2, microns: 660 },
      { setting: 8.1, microns: 790 },
      { setting: 11.0, microns: 940 },
      { setting: 14.0, microns: 1120 },
    ],
    finesFactor: 1.09,
    settingTemplate: 'Setting {v}',
    dialNotation: 'third_detent',
    filterOnly: true,
    notes: '15 numbered filter settings with 2 micro-detents between each number (1, 1.1, 1.2 ... 15).',
  },
  {
    id: 'generic-burr',
    name: 'Generic Burr Grinder (1–10)',
    brand: 'Generic',
    aliases: ['burr', 'generic burr', 'other burr'],
    burrType: 'conical_electric',
    scaleUnit: 'numbers',
    minSetting: 1,
    maxSetting: 10,
    stepSize: 0.5,
    umPerStep: 50,
    minUm: 180,
    maxUm: 1250,
    anchors: [
      { setting: 1.0, microns: 200 },
      { setting: 2.0, microns: 270 },
      { setting: 3.5, microns: 430 },
      { setting: 4.5, microns: 520 },
      { setting: 5.5, microns: 660 },
      { setting: 6.5, microns: 780 },
      { setting: 8.0, microns: 940 },
      { setting: 9.5, microns: 1120 },
    ],
    finesFactor: 1.05,
    settingTemplate: 'Setting {v} / 10',
  },
  {
    id: 'generic-blade',
    name: 'Blade Grinder (Pulse Seconds)',
    brand: 'Generic',
    aliases: ['blade', 'generic blade', 'whirly blade'],
    burrType: 'blade',
    scaleUnit: 'step',
    minSetting: 4,
    maxSetting: 25,
    stepSize: 1,
    umPerStep: 45,
    minUm: 350,
    maxUm: 1200,
    // Inverted intuition note: shorter pulses -> coarser; we store pulse-count scale cleanly via anchors
    // Keep anchors monotonically increasing by setting = coarseness index (1=fine 20s pulse ... 10=coarse 6s pulse)
    anchors: [
      { setting: 4, microns: 380 },
      { setting: 8, microns: 520 },
      { setting: 12, microns: 680 },
      { setting: 16, microns: 840 },
      { setting: 20, microns: 980 },
      { setting: 24, microns: 1120 },
    ],
    finesFactor: 1.38,
    settingTemplate: 'Coarseness {v}',
    filterOnly: true,
    notes: 'Blade mills create wide bimodal fines and boulders (unsuitable for espresso or Turkish); shake gently during short 2-second pulses for immersion or coarse drip.',
  },
];

const GRINDER_BY_ID = new Map<string, GrinderProfile>(
  GRINDER_PROFILES.map((g) => [g.id, g]),
);

export function getGrinderProfile(grinderId: string): GrinderProfile {
  return (
    findGrinderByNameOrId(grinderId) ??
    GRINDER_BY_ID.get('generic-burr')!
  );
}

function normalizeGrinderQueryTokens(raw: string): {
  spaced: string;
  compact: string;
} {
  const spaced = normalizeCoffeeSearchText(raw.replace(/\+/g, ' plus '));
  return {
    spaced,
    compact: spaced.replace(/\s+/g, ''),
  };
}

export function findGrinderByNameOrId(
  query: string | undefined,
): GrinderProfile | undefined {
  if (!query || !query.trim()) return undefined;
  const qRaw = query.trim().toLowerCase();
  const direct = GRINDER_BY_ID.get(qRaw);
  if (direct) return direct;

  const { spaced: qSpaced, compact: qCompact } = normalizeGrinderQueryTokens(query);
  if (!qCompact) return undefined;

  // 1. Prefer exact normalized or compact ID, name, brand+alias, or alias match
  for (const g of GRINDER_PROFILES) {
    const candidates = [
      g.id,
      g.name,
      `${g.brand} ${g.name}`,
      ...g.aliases,
      ...g.aliases.map((a) => `${g.brand} ${a}`),
    ];
    for (const cand of candidates) {
      const { spaced, compact } = normalizeGrinderQueryTokens(cand);
      if (spaced === qSpaced || compact === qCompact) {
        return g;
      }
    }
  }

  // 2. Word-boundary longest alias/name match (e.g. "baratza encore esp" > "encore",
  // "timemore c3 esp" > "timemore c3", "Fellow Ode 2 grinder" -> fellow-ode-gen2)
  let bestWord: GrinderProfile | undefined;
  let bestWordLen = 0;
  const paddedQuery = ` ${qSpaced} `;
  for (const g of GRINDER_PROFILES) {
    for (const cand of [g.name, ...g.aliases]) {
      const { spaced } = normalizeGrinderQueryTokens(cand);
      if (spaced && paddedQuery.includes(` ${spaced} `) && spaced.length > bestWordLen) {
        bestWord = g;
        bestWordLen = spaced.length;
      }
    }
  }
  if (bestWord) return bestWord;

  // 3. Fallback compact substring match for collapsed shorthands >= 3 chars (e.g. "my1zpressojxpro")
  let bestCompact: GrinderProfile | undefined;
  let bestCompactLen = 0;
  for (const g of GRINDER_PROFILES) {
    for (const cand of [g.name, ...g.aliases]) {
      const { compact } = normalizeGrinderQueryTokens(cand);
      if (
        compact.length >= 3 &&
        qCompact.includes(compact) &&
        compact.length > bestCompactLen
      ) {
        bestCompact = g;
        bestCompactLen = compact.length;
      }
    }
  }
  return bestCompact;
}

function roundToStep(value: number, step: number): number {
  const rounded = Math.round(value / step) * step;
  // Avoid floating-point tails like 5.300000000000001
  const decimals = step < 1 ? Math.min(2, String(step).split('.')[1]?.length ?? 1) : 0;
  return Number(rounded.toFixed(decimals));
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/**
 * Convert physical third-detent notation (`5`, `5.1`, `5.2` on Fellow Ode Gen 2 & OXO)
 * OR continuous mathematical third-fractions (`5.33`, `5.67`) to continuous thirds (`5.0`, `5.333`, `5.667`).
 */
function detentToContinuous(setting: number): number {
  const whole = Math.floor(setting + 1e-6);
  const frac = Math.max(0, setting - whole);
  if (frac < 0.05) return whole;
  if (frac < 0.15) return whole + 1 / 3; // physical .1 detent (1/3 step)
  if (frac < 0.25) return whole + 2 / 3; // physical .2 detent (2/3 step)
  if (frac < 0.5) return whole + 1 / 3; // continuous ~0.33 third
  if (frac < 0.84) return whole + 2 / 3; // continuous ~0.67 two-thirds
  return whole + 1;
}

/**
 * Snap a continuous mathematical position onto physical third-detent steps (`1, 1.1, 1.2, ..., max`).
 * Never produces computer decimals like `0.99`, `1.65`, `4.29`, `4.95`, or `7.92`!
 */
function continuousToDetent(
  continuousVal: number,
  minSetting: number,
  maxSetting: number,
): { setting: number; clamped: boolean } {
  const minIdx = Math.round(minSetting * 3);
  const maxIdx = Math.round(maxSetting * 3);
  const rawIdx = Math.round(continuousVal * 3);
  const clampedIdx = clamp(rawIdx, minIdx, maxIdx);
  const whole = Math.floor(clampedIdx / 3);
  const sub = clampedIdx % 3;
  const setting = Number((whole + sub * 0.1).toFixed(1));
  return { setting, clamped: clampedIdx !== rawIdx };
}

/**
 * Format a numeric grinder setting using the grinder's native physical dial/click notation:
 *   - `tenth_dial` (Timemore S3): `Dial 5.4 (54 clicks)`
 *   - `third_detent` (Fellow Ode Gen 2 / OXO): `Dial 5`, `Dial 5.1`, `Dial 5.2` (never `4.95`!)
 *   - `default`: template with cleanly rounded step.
 */
export function formatGrinderSetting(
  grinder: GrinderProfile,
  setting: number,
): string {
  if (grinder.dialNotation === 'tenth_dial') {
    const clicks = Math.round(setting);
    const dial = (clicks / 10).toFixed(1);
    return grinder.settingTemplate
      .replace('{d}', dial)
      .replace('{v}', String(clicks));
  }
  if (grinder.dialNotation === 'third_detent') {
    const snapped = continuousToDetent(
      detentToContinuous(setting),
      grinder.minSetting,
      grinder.maxSetting,
    ).setting;
    const display = Number.isInteger(snapped)
      ? String(snapped)
      : snapped.toFixed(1);
    return grinder.settingTemplate.replace('{v}', display);
  }
  const display =
    grinder.stepSize >= 1
      ? String(Math.round(setting))
      : String(roundToStep(setting, grinder.stepSize));
  return grinder.settingTemplate.replace('{v}', display);
}

/**
 * Parse a logged grinder setting string (e.g. `"Dial 5.5"`, `"5.5"`, `"click 59"`,
 * `"Dial 5.4 (54 clicks)"`, `"Setting 25"`, `"5.2"`) into the grinder's canonical numeric setting.
 */
export function parseGrinderSettingLabel(
  grinderId: string,
  rawSetting: string | undefined,
): number | null {
  if (!rawSetting || !rawSetting.trim()) return null;
  const grinder = getGrinderProfile(grinderId);
  const text = rawSetting.trim();

  // For tenth_dial grinders (Timemore S3): prefer explicit "(54 clicks)" or "click 59";
  // interpret "Dial 5.5" or "5.5" (<= 10) as tenths -> 55 clicks!
  if (grinder.dialNotation === 'tenth_dial') {
    const clickMatch = text.match(/(\d+(?:\.\d+)?)\s*clicks?\b|clicks?\s*(\d+(?:\.\d+)?)/i);
    if (clickMatch) {
      const n = Number(clickMatch[1] ?? clickMatch[2]);
      if (Number.isFinite(n) && n >= 0) {
        return Math.round(clamp(n, grinder.minSetting, grinder.maxSetting));
      }
    }
    const dialMatch = text.match(/dial\s*(\d+(?:\.\d+)?)/i);
    if (dialMatch) {
      const n = Number(dialMatch[1]);
      if (Number.isFinite(n) && n >= 0) {
        const clicks = n <= 10 ? Math.round(n * 10) : Math.round(n);
        return Math.round(clamp(clicks, grinder.minSetting, grinder.maxSetting));
      }
    }
    const bare = text.match(/(\d+(?:\.\d+)?)/);
    if (bare) {
      const n = Number(bare[1]);
      if (Number.isFinite(n) && n >= 0) {
        const clicks = n <= 10 ? Math.round(n * 10) : Math.round(n);
        return Math.round(clamp(clicks, grinder.minSetting, grinder.maxSetting));
      }
    }
    return null;
  }

  const m = text.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;

  if (grinder.dialNotation === 'third_detent') {
    return continuousToDetent(
      detentToContinuous(val),
      grinder.minSetting,
      grinder.maxSetting,
    ).setting;
  }

  return clamp(
    roundToStep(val, grinder.stepSize),
    grinder.minSetting,
    grinder.maxSetting,
  );
}

/**
 * Extract the raw unclamped numeric setting from a dial string so cross-scale
 * mismatches (e.g. `65` on a `1..11` Ode dial) can be detected before range clamping.
 */
function parseRawUnclampedDialSetting(
  grinder: GrinderProfile,
  rawSetting: string | undefined,
): number | null {
  if (!rawSetting || !rawSetting.trim()) return null;
  const text = rawSetting.trim();

  if (grinder.dialNotation === 'tenth_dial') {
    const clickMatch = text.match(
      /(\d+(?:\.\d+)?)\s*clicks?\b|clicks?\s*(\d+(?:\.\d+)?)/i,
    );
    if (clickMatch) {
      const n = Number(clickMatch[1] ?? clickMatch[2]);
      return Number.isFinite(n) ? Math.round(n) : null;
    }
    const dialMatch = text.match(/dial\s*(\d+(?:\.\d+)?)/i);
    if (dialMatch) {
      const n = Number(dialMatch[1]);
      if (!Number.isFinite(n)) return null;
      return n <= 10 ? Math.round(n * 10) : Math.round(n);
    }
    const bare = text.match(/([+-]?\d+(?:\.\d+)?)/);
    if (bare) {
      const n = Number(bare[1]);
      if (!Number.isFinite(n)) return null;
      return n <= 10 ? Math.round(n * 10) : Math.round(n);
    }
    return null;
  }

  const m = text.match(/([+-]?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * Validate whether an `OmniParticleCalibration` applies to `grinder` (`BT-140`):
 *   1. If `omni.grinderId` is set, it MUST canonically match `grinder.id` (blocking
 *      Timemore S3 `Dial 6.5 -> 565 µm` from poisoning `xbloom-omni` into `1600 µm` boulders).
 *   2. If `omni.grinderId` is absent, the raw dial value must sit inside `[minSetting, maxSetting]`
 *      and must not diverge from `grinder`'s native D50 curve at that setting by `> 2.2x`.
 */
function resolveScopedOmniAnchorSetting(
  grinder: GrinderProfile,
  omni?: OmniParticleCalibration | null,
): number | null {
  if (
    !omni ||
    omni.d50Um === undefined ||
    !Number.isFinite(omni.d50Um) ||
    omni.d50Um <= 4
  ) {
    return null;
  }

  const hasExplicitScope =
    typeof omni.grinderId === 'string' && omni.grinderId.trim() !== '';
  if (hasExplicitScope) {
    const scopedProfile = findGrinderByNameOrId(omni.grinderId);
    const scopedId = scopedProfile
      ? scopedProfile.id
      : omni.grinderId!.trim().toLowerCase();
    if (scopedId !== grinder.id) {
      return null;
    }
  }

  const rawOmniDial =
    omni.dial ??
    (omni.dialNumber !== undefined && Number.isFinite(omni.dialNumber)
      ? String(omni.dialNumber)
      : undefined);

  if (!hasExplicitScope) {
    const unclamped = parseRawUnclampedDialSetting(grinder, rawOmniDial);
    if (
      unclamped === null ||
      unclamped < grinder.minSetting - 1e-6 ||
      unclamped > grinder.maxSetting + 1e-6
    ) {
      return null;
    }
  }

  const omniSetting = parseGrinderSettingLabel(grinder.id, rawOmniDial);
  if (omniSetting === null) return null;

  if (!hasExplicitScope) {
    const nativeAtAnchorUm = grinderSettingToMicrons(grinder.id, omniSetting);
    const shiftRatio = Math.max(
      omni.d50Um / Math.max(1, nativeAtAnchorUm),
      nativeAtAnchorUm / Math.max(1, omni.d50Um),
    );
    if (shiftRatio > 2.2) {
      return null;
    }
  }

  return omniSetting;
}

/**
 * Predict real optical volume-median particle size D50 (µm) anchored to a user's
 * DiFluid Omni measurement (e.g. `Dial 6.5 -> 565 µm` => `Dial 5.5 -> ~478 µm`),
 * keeping physical optical D50 strictly distinct from nominal burr-gap microns
 * and strictly scoped to the calibrated grinder (`BT-140`).
 */
export function predictOmniOpticalD50Um(
  grinderId: string,
  setting: number,
  omni?: OmniParticleCalibration,
): number | undefined {
  const grinder = getGrinderProfile(grinderId);
  const omniSetting = resolveScopedOmniAnchorSetting(grinder, omni);
  if (omniSetting === null || !omni || omni.d50Um === undefined) {
    return undefined;
  }

  const isDetent = grinder.dialNotation === 'third_detent';
  const sCur = isDetent ? detentToContinuous(setting) : setting;
  const sRef = isDetent ? detentToContinuous(omniSetting) : omniSetting;
  const zeroRef = grinder.minSetting === 0 ? 0 : Math.max(0, grinder.minSetting - 1);

  const denom = Math.max(0.5, sRef - zeroRef);
  const numer = Math.max(0, sCur - zeroRef);
  const rawD50 = omni.d50Um * (numer / denom);
  // BT-179: Physical Turkish roasted-cell floor (>= 75 µm D50 at Dial 0.0, strictly monotonic across all clicks)
  const physicalD50 = rawD50 < 115 ? 75 + (rawD50 / 115) * 40 : rawD50;
  return Math.round(clamp(physicalD50, 75, 1600));
}

/**
 * Exact mathematical inverse of `predictOmniOpticalD50Um`: map a target optical D50 (µm)
 * back onto the calibrated grinder's physical dial/click setting so `A -> B -> A` swaps
 * preserve round-trip bijection when DiFluid Omni calibration is active.
 */
export function invertOmniOpticalD50ToGrinderSetting(
  grinderId: string,
  targetD50Um: number,
  omni?: OmniParticleCalibration | null,
):
  | {
      grinder: GrinderProfile;
      setting: number;
      label: string;
      clamped: boolean;
    }
  | undefined {
  const grinder = getGrinderProfile(grinderId);
  const omniSetting = resolveScopedOmniAnchorSetting(grinder, omni);
  if (omniSetting === null || !omni || omni.d50Um === undefined) {
    return undefined;
  }

  const isDetent = grinder.dialNotation === 'third_detent';
  const sRef = isDetent ? detentToContinuous(omniSetting) : omniSetting;
  const zeroRef =
    grinder.minSetting === 0 ? 0 : Math.max(0, grinder.minSetting - 1);
  const denom = Math.max(0.5, sRef - zeroRef);
  const safeD50 = Number.isFinite(targetD50Um)
    ? Math.max(75, targetD50Um)
    : 565;
  const unflooredD50 =
    safeD50 < 115 ? ((safeD50 - 75) / 40) * 115 : safeD50;
  const rawContinuous = zeroRef + denom * (unflooredD50 / omni.d50Um);

  if (isDetent) {
    const snapped = continuousToDetent(
      rawContinuous,
      grinder.minSetting,
      grinder.maxSetting,
    );
    return {
      grinder,
      setting: snapped.setting,
      label: formatGrinderSetting(grinder, snapped.setting),
      clamped: snapped.clamped,
    };
  }

  const unclampedRounded = roundToStep(rawContinuous, grinder.stepSize);
  const setting = clamp(
    unclampedRounded,
    grinder.minSetting,
    grinder.maxSetting,
  );
  return {
    grinder,
    setting,
    label: formatGrinderSetting(grinder, setting),
    clamped: setting !== unclampedRounded,
  };
}

/**
 * Convert a target median particle size (µm) into a calibrated grinder setting
 * using piecewise-linear interpolation across the grinder's measured anchors
 * plus any per-user calibration offset (`offsetUm`, `scaleFactor`, `offsetSteps`).
 */
export function micronsToGrinderSetting(
  grinderId: string,
  targetUm: number,
  calibration?: UserGrinderCalibration,
): {
  grinder: GrinderProfile;
  setting: number;
  label: string;
  clamped: boolean;
} {
  const grinder = getGrinderProfile(grinderId);
  const safeTargetUm = Number.isFinite(targetUm) ? targetUm : 660;
  const offsetUm =
    calibration?.offsetUm !== undefined && Number.isFinite(calibration.offsetUm)
      ? calibration.offsetUm
      : 0;
  const offsetSteps =
    calibration?.offsetSteps !== undefined &&
    Number.isFinite(calibration.offsetSteps)
      ? calibration.offsetSteps
      : 0;
  const scaleFactor =
    calibration?.scaleFactor &&
    Number.isFinite(calibration.scaleFactor) &&
    calibration.scaleFactor > 0
      ? calibration.scaleFactor
      : 1.0;
  const adjustedUm = (safeTargetUm + offsetUm) * scaleFactor;

  const isDetent = grinder.dialNotation === 'third_detent';
  const anchorVal = (s: number) => (isDetent ? detentToContinuous(s) : s);
  const anchors = grinder.anchors;
  let rawSetting: number;

  if (adjustedUm <= anchors[0]!.microns) {
    const a0 = anchors[0]!;
    const a1 = anchors[1]!;
    const slope = (anchorVal(a1.setting) - anchorVal(a0.setting)) / Math.max(1, a1.microns - a0.microns);
    rawSetting = anchorVal(a0.setting) + (adjustedUm - a0.microns) * slope;
  } else if (adjustedUm >= anchors[anchors.length - 1]!.microns) {
    const a0 = anchors[anchors.length - 2]!;
    const a1 = anchors[anchors.length - 1]!;
    const slope = (anchorVal(a1.setting) - anchorVal(a0.setting)) / Math.max(1, a1.microns - a0.microns);
    rawSetting = anchorVal(a1.setting) + (adjustedUm - a1.microns) * slope;
  } else {
    rawSetting = anchorVal(anchors[0]!.setting);
    for (let i = 0; i < anchors.length - 1; i++) {
      const lo = anchors[i]!;
      const hi = anchors[i + 1]!;
      if (adjustedUm >= lo.microns && adjustedUm <= hi.microns) {
        const t = (adjustedUm - lo.microns) / Math.max(1, hi.microns - lo.microns);
        rawSetting = anchorVal(lo.setting) + t * (anchorVal(hi.setting) - anchorVal(lo.setting));
        break;
      }
    }
  }

  if (isDetent) {
    rawSetting += offsetSteps / 3;
    const snapped = continuousToDetent(rawSetting, grinder.minSetting, grinder.maxSetting);
    return {
      grinder,
      setting: snapped.setting,
      label: formatGrinderSetting(grinder, snapped.setting),
      clamped: snapped.clamped,
    };
  }

  rawSetting += offsetSteps;
  const unclampedRounded = roundToStep(rawSetting, grinder.stepSize);
  const setting = clamp(unclampedRounded, grinder.minSetting, grinder.maxSetting);
  const clamped = setting !== unclampedRounded;

  return {
    grinder,
    setting,
    label: formatGrinderSetting(grinder, setting),
    clamped,
  };
}

/**
 * Inverse mapping: convert a grinder setting back into approximate median particle size (µm).
 */
export function grinderSettingToMicrons(
  grinderId: string,
  setting: number,
  calibration?: UserGrinderCalibration,
): number {
  const grinder = getGrinderProfile(grinderId);
  const offsetSteps =
    calibration?.offsetSteps !== undefined &&
    Number.isFinite(calibration.offsetSteps)
      ? calibration.offsetSteps
      : 0;
  const offsetUm =
    calibration?.offsetUm !== undefined && Number.isFinite(calibration.offsetUm)
      ? calibration.offsetUm
      : 0;
  const isDetent = grinder.dialNotation === 'third_detent';
  const anchorVal = (s: number) => (isDetent ? detentToContinuous(s) : s);
  const safeSetting = Number.isFinite(setting) ? setting : grinder.anchors[0]!.setting;
  const baseSetting = isDetent
    ? detentToContinuous(safeSetting) - offsetSteps / 3
    : safeSetting - offsetSteps;
  const anchors = grinder.anchors;

  let um: number;
  if (baseSetting <= anchorVal(anchors[0]!.setting)) {
    const a0 = anchors[0]!;
    const a1 = anchors[1]!;
    const slope = (a1.microns - a0.microns) / Math.max(0.01, anchorVal(a1.setting) - anchorVal(a0.setting));
    um = a0.microns + (baseSetting - anchorVal(a0.setting)) * slope;
  } else if (baseSetting >= anchorVal(anchors[anchors.length - 1]!.setting)) {
    const a0 = anchors[anchors.length - 2]!;
    const a1 = anchors[anchors.length - 1]!;
    const slope = (a1.microns - a0.microns) / Math.max(0.01, anchorVal(a1.setting) - anchorVal(a0.setting));
    um = a1.microns + (baseSetting - anchorVal(a1.setting)) * slope;
  } else {
    um = anchors[0]!.microns;
    for (let i = 0; i < anchors.length - 1; i++) {
      const lo = anchors[i]!;
      const hi = anchors[i + 1]!;
      const loS = anchorVal(lo.setting);
      const hiS = anchorVal(hi.setting);
      if (baseSetting >= loS && baseSetting <= hiS) {
        const t = (baseSetting - loS) / Math.max(0.01, hiS - loS);
        um = lo.microns + t * (hi.microns - lo.microns);
        break;
      }
    }
  }

  const scaleFactor =
    calibration?.scaleFactor && Number.isFinite(calibration.scaleFactor) && calibration.scaleFactor > 0
      ? calibration.scaleFactor
      : 1.0;
  return Math.round(clamp(um / scaleFactor - offsetUm, grinder.minUm, grinder.maxUm));
}
