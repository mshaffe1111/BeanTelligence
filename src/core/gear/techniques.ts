/**
 * All 14 Canonical Non-Placebo Brew Techniques (Classic, World-Champion, Peer-Reviewed & Iced)
 * + Method Compatibility Matrix derived directly from `BREW_METHODS[id].supportsTechniques`.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  BrewTechniqueId,
  BrewTechniqueSpec,
} from '../contracts';
import { ALL_BREW_METHOD_IDS, ALL_BREW_TECHNIQUE_IDS } from '../contracts';
import { BREW_METHODS } from './methods';

function methodsSupporting(tid: BrewTechniqueId): BrewMethodId[] {
  return ALL_BREW_METHOD_IDS.filter((mid) =>
    BREW_METHODS[mid].supportsTechniques.includes(tid),
  );
}

export const BREW_TECHNIQUES: Record<BrewTechniqueId, BrewTechniqueSpec> = {
  standard: {
    id: 'standard',
    legacyKey: 'standard',
    name: 'Standard Balanced Recipe',
    shortName: 'Standard',
    description:
      'Physics-calibrated signature schedule tuned to your brewer geometry, bean solubility, roast age, and water chemistry.',
    compatibleMethods: methodsSupporting('standard'),
    evidenceTier: 'peer_reviewed',
    beginnerFriendly: true,
    plainOneLiner: 'Warm, reliable everyday cup tuned automatically for your beans.',
  },
  pulse: {
    id: 'pulse',
    legacyKey: 'pulse_4_6',
    name: '4:6 Pulse Pours (Tetsu Kasuya)',
    shortName: '4:6 Pulse',
    description:
      'Splits water into 40% (2 pours steering brightness vs. sweetness) and 60% (2–4 pulses steering strength), draining between pours.',
    compatibleMethods: methodsSupporting('pulse'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'Tetsu Kasuya (2016 World Brewers Cup Champion)',
    beginnerFriendly: true,
    plainOneLiner: 'Coarser grind and easy timed pulses that let you dial sweetness vs. strength.',
  },
  flash: {
    id: 'flash',
    legacyKey: 'flash_iced',
    name: 'Flash Iced (Brew onto Ice)',
    shortName: 'Flash Iced',
    description:
      'Swaps ~40% of brew water for ice in the carafe and pours concentrated hot coffee straight onto the ice to lock in bright aromatics.',
    compatibleMethods: methodsSupporting('flash'),
    evidenceTier: 'physics_model',
    creatorAttribution: 'Japanese Iced Pour-Over Tradition',
    beginnerFriendly: true,
    plainOneLiner: 'Drip hot concentrated coffee straight onto ice for sparkling chilled fruit.',
  },
  iceafter: {
    id: 'iceafter',
    legacyKey: 'iced_after',
    name: 'Iced After (Brew Hot, Pour Over Ice)',
    shortName: 'Iced After',
    description:
      'Brews a slightly stronger hot cup first, then chills it over a measured glass of ice; works cleanly on immersion and pressure brewers.',
    compatibleMethods: methodsSupporting('iceafter'),
    evidenceTier: 'craft_convention',
    beginnerFriendly: true,
    plainOneLiner: 'Brew slightly richer hot, then pour over fresh ice cubes to chill fast.',
  },
  hoffmann: {
    id: 'hoffmann',
    legacyKey: 'hoffmann_5_pulse',
    name: 'James Hoffmann 5-Pulse 1-Cup',
    shortName: 'Hoffmann 5-Pulse',
    description:
      '3x bloom with gentle swirl, followed by four rapid 20% pulses every 10–15s to keep single-cup slurry heat high and extraction uniform.',
    compatibleMethods: methodsSupporting('hoffmann'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'James Hoffmann (2007 World Barista Champion)',
    beginnerFriendly: false,
    plainOneLiner: 'Five steady mini-pours keep small single cups hot, sweet, and full.',
  },
  hedrick_121: {
    id: 'hedrick_121',
    legacyKey: 'hedrick_1_2_1',
    name: 'Lance Hedrick 1-2-1 Clarity',
    shortName: 'Hedrick 1-2-1',
    description:
      '1 generous 3x bloom, a full 2-minute (120s) degassing pause so trapped CO2 vents completely, and 1 unbroken laminar main pour.',
    compatibleMethods: methodsSupporting('hedrick_121'),
    evidenceTier: 'physics_model',
    creatorAttribution: 'Lance Hedrick',
    beginnerFriendly: true,
    plainOneLiner: 'Bloom once, wait two full minutes, then pour the rest in one calm stream.',
  },
  rao_two_pour: {
    id: 'rao_two_pour',
    legacyKey: 'rao_two_pour',
    name: 'Scott Rao 2-Pour + Leveling Spin',
    shortName: 'Rao 2-Pour',
    description:
      '3x excavating bloom followed by two structured thermal-mass pours and a gentle horizontal Rao spin so the coffee bed finishes table-flat.',
    compatibleMethods: methodsSupporting('rao_two_pour'),
    evidenceTier: 'physics_model',
    creatorAttribution: 'Scott Rao',
    beginnerFriendly: false,
    plainOneLiner: 'Two deep pours plus a gentle leveling swirl for high, even sweetness.',
  },
  osmotic_flow: {
    id: 'osmotic_flow',
    legacyKey: 'osmotic_flow',
    name: 'Cafec Osmotic Flow (Center Dome)',
    shortName: 'Osmotic Flow',
    description:
      'Delicate center-coin stream into the rising coffee dome without washing the outer grounds wall, trapping fines and highlighting syrupy sweetness.',
    compatibleMethods: methodsSupporting('osmotic_flow'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'Shigeyoshi Nakatsuka (Cafec Japan)',
    beginnerFriendly: false,
    plainOneLiner: 'Gentle center-only stream that keeps bitterness out of medium and dark roasts.',
  },
  april_50_50: {
    id: 'april_50_50',
    legacyKey: 'april_50_50',
    name: 'Patrik Rolf 50/50 (Circle + Center)',
    shortName: 'April 50/50',
    description:
      'Two equal 50% pours at 0:00 and 0:35, each split 30% fast outer circle + 70% calm center pour over a coarser flat-bottom bed.',
    compatibleMethods: methodsSupporting('april_50_50'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'Patrik Rolf (April Coffee Copenhagen, WBrC Finalist)',
    beginnerFriendly: true,
    plainOneLiner: 'Two identical 50% pours for tea-clean Nordic sweetness on flat-bottom drippers.',
  },
  gagne_zero_bypass: {
    id: 'gagne_zero_bypass',
    legacyKey: 'gagne_zero_bypass',
    name: 'Jonathan Gagné Steeped-Valve Zero-Bypass',
    shortName: 'Gagné Zero-Bypass',
    description:
      '60-second closed-valve steeped bloom followed by gentle 1 cm dispersion head pulses at 1:17+ over a coarser zero-bypass bed.',
    compatibleMethods: methodsSupporting('gagne_zero_bypass'),
    evidenceTier: 'peer_reviewed',
    creatorAttribution: 'Jonathan Gagné (The Physics of Filter Coffee)',
    beginnerFriendly: false,
    plainOneLiner: 'Closed-valve bloom and zero sidewall bypass for ultra-even, lush extraction.',
  },
  aeropress_inverted: {
    id: 'aeropress_inverted',
    legacyKey: 'aeropress_inverted',
    name: 'Inverted AeroPress Full Steep',
    shortName: 'Inverted Steep',
    description:
      'Plunger-down inverted chamber eliminates early drip-through during a full 95s immersion steep before flipping onto your mug for a 30s press.',
    compatibleMethods: methodsSupporting('aeropress_inverted'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'World AeroPress Championship Circuit',
    beginnerFriendly: false,
    plainOneLiner: 'Brew upside-down so not a single drop escapes until you flip and press.',
  },
  aeropress_prismo: {
    id: 'aeropress_prismo',
    legacyKey: 'aeropress_prismo',
    name: 'Fellow Prismo / Flow-Control Shot',
    shortName: 'Prismo Concentrate',
    description:
      'Fine-grind 1:3.2 espresso-style concentrate brewed behind a pressure-actuated valve for rich crema-topped shots, Americanos, or iced lattes.',
    compatibleMethods: methodsSupporting('aeropress_prismo'),
    evidenceTier: 'craft_convention',
    creatorAttribution: 'Fellow Prismo / AeroPress Flow-Control Protocol',
    beginnerFriendly: true,
    plainOneLiner: 'Short, fine-ground 1:3.2 shot built for home lattes or crisp Americanos.',
  },
  espresso_turbo: {
    id: 'espresso_turbo',
    legacyKey: 'espresso_turbo',
    name: 'Hendon / Cameron 6-Bar Turbo Shot',
    shortName: '6-Bar Turbo Shot',
    description:
      'Coarser espresso grind pulled at 6 bar to 1:2.8 in 15–17 seconds, eliminating localized fine-puck channeling for sweeter, higher-EY clarity.',
    compatibleMethods: methodsSupporting('espresso_turbo'),
    evidenceTier: 'peer_reviewed',
    creatorAttribution: 'Cameron, Morisco, Foster & Hendon (2020, Matter)',
    beginnerFriendly: false,
    plainOneLiner: 'Coarser, faster 16-second 6-bar shot that unlocks juicy fruit without channeling.',
  },
  espresso_blooming: {
    id: 'espresso_blooming',
    legacyKey: 'espresso_blooming',
    name: 'Scott Rao 30s Blooming Lever Shot',
    shortName: '30s Blooming Shot',
    description:
      'Low-pressure 2-bar pre-wetting soak followed by a full 30-second zero-flow puck bloom and a smooth 8-to-4 bar declining ramp to 1:2.6.',
    compatibleMethods: methodsSupporting('espresso_blooming'),
    evidenceTier: 'physics_model',
    creatorAttribution: 'Scott Rao & Decent / Lever Profiling Research',
    beginnerFriendly: false,
    plainOneLiner: 'Soak the espresso puck for 30 seconds before ramping pressure for syrupy light roasts.',
  },
};

export const BREW_TECHNIQUE_LIST: readonly BrewTechniqueSpec[] =
  ALL_BREW_TECHNIQUE_IDS.map((id) => BREW_TECHNIQUES[id]);

/** Return all compatible BrewTechniqueSpecs for a given BrewMethodId. */
export function techniquesForMethod(
  methodId: BrewMethodId,
): BrewTechniqueSpec[] {
  const allowed = BREW_METHODS[methodId].supportsTechniques;
  return allowed.map((tid) => BREW_TECHNIQUES[tid]);
}

export function isTechniqueCompatible(
  methodId: BrewMethodId,
  techniqueId: BrewTechniqueId,
): boolean {
  return BREW_METHODS[methodId].supportsTechniques.includes(techniqueId);
}
