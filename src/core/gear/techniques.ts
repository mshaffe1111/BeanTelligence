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
      'Physics-calibrated baseline tailored to the brewer geometry, bean solubility, roast age, and water chemistry.',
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
    ],
    evidenceTier: 'peer_reviewed',
  },
  pulse: {
    id: 'pulse',
    legacyKey: 'pulse_4_6',
    name: '4:6 Pulse Pours (Tetsu Kasuya)',
    shortName: '4:6 Pulse',
    description:
      'Splits water into 40% (2 pours controlling brightness vs. sweetness) and 60% (2–4 pulses controlling strength), letting the bed drain between pours.',
    compatibleMethods: ['v60', 'kalita', 'chemex'],
    evidenceTier: 'craft_convention',
  },
  flash: {
    id: 'flash',
    legacyKey: 'flash_iced',
    name: 'Flash Iced (Brew onto Ice)',
    shortName: 'Flash Iced',
    description:
      'Replaces ~40% of brew water with ice in the carafe and brews a concentrated hot pour-over directly onto the ice to lock in delicate aromatics.',
    compatibleMethods: [
      'v60',
      'kalita',
      'chemex',
      'switch',
      'clever',
      'aeropress',
      'phin',
      'drip',
    ],
    evidenceTier: 'physics_model',
  },
  iceafter: {
    id: 'iceafter',
    legacyKey: 'iced_after',
    name: 'Iced After (Brew Hot, Pour Over Ice)',
    shortName: 'Iced After',
    description:
      'Brews slightly stronger hot coffee first, then cools over a measured ice glass afterward—works cleanly on immersion & pressure brewers.',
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
