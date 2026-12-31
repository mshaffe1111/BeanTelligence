/**
 * All 4 Canonical Brew Techniques + Method Compatibility Matrix.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  BrewTechniqueId,
  BrewTechniqueSpec,
} from '../contracts';
import { ALL_BREW_TECHNIQUE_IDS } from '../contracts';
import { BREW_METHODS } from './methods';

export const BREW_TECHNIQUES: Record<BrewTechniqueId, BrewTechniqueSpec> = {
  standard: {
    id: 'standard',
    legacyKey: 'standard',
    name: 'Standard Recipe',
    shortName: 'Standard',
    description:
      'Physics-calibrated baseline tuned to your brewer geometry, bean solubility, roast age, and water chemistry.',
    compatibleMethods: [
      'v60',
      'kalita',
      'chemex',
      'switch',
      'clever',
      'siphon',
      'aeropress',
      'press',
      'moka',
      'turkish',
      'phin',
      'espresso',
      'drip',
      'cold',
      'xbloom',
    ],
    evidenceTier: 'peer_reviewed',
  },
  pulse: {
    id: 'pulse',
    legacyKey: 'pulse_4_6',
    name: '4:6 Pulse Pours (Tetsu Kasuya)',
    shortName: '4:6 Pulse',
    description:
      'Splits water into 40% (2 pours steering brightness vs. sweetness) and 60% (2–4 pulses steering strength), draining between pours.',
    compatibleMethods: ['v60', 'kalita', 'chemex', 'xbloom'],
    evidenceTier: 'craft_convention',
  },
  flash: {
    id: 'flash',
    legacyKey: 'flash_iced',
    name: 'Flash Iced (Brew onto Ice)',
    shortName: 'Flash Iced',
    description:
      'Swaps ~40% of brew water for ice in the carafe and pours concentrated hot coffee straight onto the ice to lock in bright aromatics.',
    compatibleMethods: [
      'v60',
      'kalita',
      'chemex',
      'switch',
      'clever',
      'aeropress',
      'phin',
      'drip',
      'xbloom',
    ],
    evidenceTier: 'physics_model',
  },
  iceafter: {
    id: 'iceafter',
    legacyKey: 'iced_after',
    name: 'Iced After (Brew Hot, Pour Over Ice)',
    shortName: 'Iced After',
    description:
      'Brews a slightly stronger hot cup first, then chills it over a measured glass of ice; works cleanly on immersion and pressure brewers.',
    compatibleMethods: [
      'v60',
      'kalita',
      'chemex',
      'switch',
      'clever',
      'siphon',
      'aeropress',
      'press',
      'moka',
      'phin',
      'espresso',
      'drip',
      'xbloom',
    ],
    evidenceTier: 'craft_convention',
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
