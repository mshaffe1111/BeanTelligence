/**
 * Research-Backed `Dripper x Bean x Pulse-Stage` Gooseneck Pour Trajectory Engine (`BT-186`).
 *
 * Scientific & Competition Grounding:
 *   - Jonathan Gagné (*The Physics of Filter Coffee*, Ch. 3 & 5):
 *       Rayleigh-Plateau gooseneck stream breakup height (~10-12 cm max laminar reach),
 *       kinetic agitation energy vs. height, and lateral fines migration into paper sidewalls.
 *   - Patrik Rolf (April Coffee Copenhagen, World Brewers Cup):
 *       Outer circular wetting ring (~0.78R) transitioning smoothly into a dead-center column.
 *   - Shigeyoshi Nakatsuka (CAFEC Japan — Deep 27 & Osmotic Flow):
 *       Micro-spiral core wetting (0.48R) followed by vertical center-column percolation (0.14R)
 *       through tall narrow 27-degree columns without washing fines onto narrow cone walls.
 *   - Ceado Hoop & NextLevel Pulsar Zero-Bypass Hydrodynamics:
 *       Outer annular moat feeding (`1.16R`, never onto grounds) and low `2.5 cm` dispersion-screen pours.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports, zero em-dashes.
 */

import {
  ALL_POUR_TRAJECTORY_KINDS,
  type BrewMethodId,
  type BrewTechniqueId,
  type CoffeeBag,
  type KalitaVariantId,
  type PourStep,
  type PourTrajectoryKind,
} from '../contracts';

const VALID_POUR_TRAJECTORY_SET: ReadonlySet<string> = new Set<string>(
  ALL_POUR_TRAJECTORY_KINDS,
);

export function isPourTrajectoryKind(
  value: unknown,
): value is PourTrajectoryKind {
  return typeof value === 'string' && VALID_POUR_TRAJECTORY_SET.has(value);
}

export type PourTrajectoryBeanContext = Partial<
  Pick<
    CoffeeBag,
    'roastLevel' | 'process' | 'origin' | 'region' | 'varietal' | 'decaf'
  >
>;

export interface StepPourTrajectoryContext {
  readonly methodId: BrewMethodId;
  readonly techniqueId?: BrewTechniqueId;
  readonly kalitaVariant?: KalitaVariantId;
  readonly step: Pick<
    PourStep,
    'kind' | 'pourWaterG' | 'isIceStep' | 'valveState' | 'label' | 'instruction'
  >;
  /** 0-based index among active liquid-pouring pulses in the recipe. */
  readonly pourPulseIndex: number;
  /** Total count of active liquid-pouring pulses in the recipe. */
  readonly totalPourPulses: number;
  readonly coffee?: PourTrajectoryBeanContext | null;
}

export interface ResolvedPourTrajectory {
  readonly pourTrajectory: PourTrajectoryKind;
  readonly pourRadiusMax01: number;
  readonly pourHeightCm: number;
  readonly pourTrajectoryLabel: string;
  readonly pourTrajectoryWhy: string;
}

const NON_GOOSENECK_MACHINE_OR_CHAMBER_METHODS: ReadonlySet<BrewMethodId> =
  new Set<BrewMethodId>([
    'xbloom',
    'espresso',
    'flair_58',
    'philips5500',
    'moka',
    'drip',
    'fellow_aiden',
    'turkish',
    'siphon',
  ]);

const ETHIOPIAN_HIGH_FINES_ORIGIN_RE =
  /\b(?:ethiopia|ethiopian|yirgacheffe|sidama|sidamo|guji|gedeb|kochere|hambela|limu|jimma|worka|halo\s*beriti|chelbessa)\b/i;

const ETHIOPIAN_LINEAGE_VARIETAL_RE =
  /\b(?:heirloom|landrace|74110|74112|74158|kurume|wolisho|daga|pink\s*bourbon|chiroso)\b/i;

const NONE_TRAJECTORY: ResolvedPourTrajectory = {
  pourTrajectory: 'none',
  pourRadiusMax01: 0,
  pourHeightCm: 0,
  pourTrajectoryLabel: 'No Active Kettle Pour',
  pourTrajectoryWhy:
    'Hold the kettle parked while the coffee bed steeps, drains, or extracts inside the chamber.',
};

/**
 * Return true when a `PourStep` represents an active manual water pour onto/into the brewer.
 * Includes closed-valve Hario Switch immersion top-up steps (`kind === 'steep'` with `pourWaterG > 0`),
 * while excluding carafe ice placement (`isIceStep`) and zero-water steep/press/drawdown holds.
 */
export function isManualPouringStep(
  methodId: BrewMethodId,
  step: Pick<PourStep, 'kind' | 'pourWaterG' | 'isIceStep'>,
): boolean {
  if (NON_GOOSENECK_MACHINE_OR_CHAMBER_METHODS.has(methodId)) {
    return false;
  }
  if (step.isIceStep || !Number.isFinite(step.pourWaterG) || step.pourWaterG <= 0) {
    return false;
  }
  return step.kind !== 'prep';
}

function isHighFinesEthiopianOrHeavyFerment(
  coffee?: PourTrajectoryBeanContext | null,
): boolean {
  if (!coffee) return false;
  const proc = coffee.process;
  if (
    proc === 'natural' ||
    proc === 'anaerobic' ||
    proc === 'carbonic' ||
    proc === 'co_ferment' ||
    proc === 'thermal_shock'
  ) {
    return true;
  }
  const originBlob = `${coffee.origin ?? ''} ${coffee.region ?? ''}`;
  if (ETHIOPIAN_HIGH_FINES_ORIGIN_RE.test(originBlob)) {
    return true;
  }
  return ETHIOPIAN_LINEAGE_VARIETAL_RE.test(coffee.varietal ?? '');
}

/**
 * Resolve the optimal fluid-dynamics pour trajectory (`PourTrajectoryKind`), outer radius (`0..1.24R`),
 * spout height (`cm`), human badge label, and plain-English physics reason for a single `PourStep`.
 */
export function resolveStepPourTrajectory(
  ctx: StepPourTrajectoryContext,
): ResolvedPourTrajectory {
  if (!isManualPouringStep(ctx.methodId, ctx.step)) {
    return NONE_TRAJECTORY;
  }

  const idx = Math.max(0, ctx.pourPulseIndex);
  const total = Math.max(1, ctx.totalPourPulses);
  const isFinalPour = idx >= total - 1;
  const coffee = ctx.coffee ?? undefined;

  // 1. Ceado Hoop — 100% annular outer moat feed (NEVER directly onto coffee bed)
  if (ctx.methodId === 'ceado_hoop') {
    return {
      pourTrajectory: 'outer_moat',
      pourRadiusMax01: 1.16,
      pourHeightCm: 4,
      pourTrajectoryLabel: 'Outer Moat Ring',
      pourTrajectoryWhy:
        'Pour into the outer annular moat only so radial holes feed the bed evenly, never onto grounds.',
    };
  }

  // 2. NextLevel Pulsar — gentle low 2.5 cm dispersion shower-cap feed
  if (ctx.methodId === 'nextlevel_pulsar') {
    return {
      pourTrajectory: 'dispersion_screen',
      pourRadiusMax01: 0.68,
      pourHeightCm: 2.5,
      pourTrajectoryLabel: 'Dispersion Cap · 2.5 cm',
      pourTrajectoryWhy:
        'Pour 2 to 3 cm above the dispersion shower cap so the flat bed stays level with zero cratering.',
    };
  }

  // 3. April Brewer (or Patrik Rolf April 50/50 technique) — 30/70 outer circle -> dead-center column
  if (ctx.methodId === 'april' || ctx.techniqueId === 'april_50_50') {
    return {
      pourTrajectory: 'circle_to_center',
      pourRadiusMax01: 0.78,
      pourHeightCm: 5,
      pourTrajectoryLabel: '50/50 Circle → Center',
      pourTrajectoryWhy:
        'Patrik Rolf method: sweep one 78% outer circle first, then finish steady in dead center.',
    };
  }

  // 4. CAFEC Deep 27 — 48% micro-spiral bloom -> 14% vertical center column on all main pours
  if (ctx.methodId === 'cafec_deep_27') {
    if (idx === 0) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.48,
        pourHeightCm: 3.5,
        pourTrajectoryLabel: 'Micro-Spiral (48%)',
        pourTrajectoryWhy:
          'Tighter 48% inner spiral wets the steep 27-degree core without plastering fines high up narrow walls.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.14,
      pourHeightCm: 3.5,
      pourTrajectoryLabel: 'Center Column · 3.5 cm',
      pourTrajectoryWhy:
        'Official CAFEC Deep 27 center column drives vertical extraction through the deep bed without wall bypass.',
    };
  }

  // 5. Immersion & Tight-Chamber Manual Kettle Fills (French Press, AeroPress, Cold Brew, Phin)
  if (ctx.methodId === 'phin') {
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.18,
      pourHeightCm: 3,
      pourTrajectoryLabel: 'Center Gravity Fill · 3 cm',
      pourTrajectoryWhy:
        'Low center pour over the perforated gravity plate saturates grounds evenly without splashing the narrow rim.',
    };
  }
  if (ctx.methodId === 'aeropress') {
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.22,
      pourHeightCm: 3.5,
      pourTrajectoryLabel: 'Chamber Center Fill',
      pourTrajectoryWhy:
        'Steady center fill wets the narrow AeroPress cylinder cleanly before paddle stirring and sealing.',
    };
  }
  if (ctx.methodId === 'press') {
    return {
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.78,
      pourHeightCm: 4.5,
      pourTrajectoryLabel: 'Full Carafe Spiral (78%)',
      pourTrajectoryWhy:
        'Spiraling across the French press surface submerges floating dry crust pockets immediately.',
    };
  }
  if (ctx.methodId === 'cold') {
    return {
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.75,
      pourHeightCm: 4,
      pourTrajectoryLabel: 'Even Jar Wetting (75%)',
      pourTrajectoryWhy:
        'Circular wetting submerges coarse cold-brew grounds evenly so zero dry clumps float.',
    };
  }

  // 6. CAFEC Osmotic Flow explicit center-dome technique
  if (ctx.techniqueId === 'osmotic_flow') {
    if (idx === 0) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.44,
        pourHeightCm: 3,
        pourTrajectoryLabel: 'Osmotic Dome Wet (44%)',
        pourTrajectoryWhy:
          'Gentle inner wetting builds an upward CO2 coffee dome while preserving the outer fines wall.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 3,
      pourTrajectoryLabel: 'Osmotic Center Thread · 3 cm',
      pourTrajectoryWhy:
        'Coin-sized center thread feeds the expanding dome while peripheral fines stay trapped out of the cup.',
    };
  }

  // 7. Bean-Driven Automatic Adaptation across Conical & Flat-Bottom Drippers
  //    (v60, origami, chemex, switch, clever, kalita [all 9 variants], orea_v4, fellow_stagg_x, timemore_b75)

  // 7A. Porous / Brittle Decaf (`coffee.decaf === true`) — low 3.5 cm gentle trajectory progression
  if (coffee?.decaf === true) {
    if (idx === 0) {
      return {
        pourTrajectory: 'full_spiral',
        pourRadiusMax01: 0.82,
        pourHeightCm: 3.5,
        pourTrajectoryLabel: 'Gentle Full Spiral (82%)',
        pourTrajectoryWhy:
          'Low 3.5 cm full spiral wets decaf evenly without fracturing brittle cell walls.',
      };
    }
    if (total >= 3 && !isFinalPour) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.54,
        pourHeightCm: 3.5,
        pourTrajectoryLabel: 'Low Modified Spiral (54%)',
        pourTrajectoryWhy:
          'Low-agitation inner spiral keeps fragile decaf fines settled off the filter.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 3.5,
      pourTrajectoryLabel: 'Gentle Center Finish',
      pourTrajectoryWhy:
        'Zero-thrash center finish prevents muddy decaf astringency.',
    };
  }

  // 7B. Dark & Medium-Dark Roasts — 72% low gentle bloom spiral -> 3 cm stationary center pour
  if (
    coffee?.roastLevel === 'dark' ||
    coffee?.roastLevel === 'medium_dark'
  ) {
    if (idx === 0) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.72,
        pourHeightCm: 3,
        pourTrajectoryLabel: 'Gentle Spiral (72%)',
        pourTrajectoryWhy:
          'Low 3 cm gentle spiral saturates porous dark roast without harsh turbulence.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 3,
      pourTrajectoryLabel: 'Low Center Pour · 3 cm',
      pourTrajectoryWhy:
        'Stationary low center pour avoids washing bitter dark-roast wall oils into the cup.',
    };
  }

  // 7C. High-Fines Ethiopian OR Heavy Natural / Anaerobic / Co-Ferment / Thermal Shock
  if (isHighFinesEthiopianOrHeavyFerment(coffee)) {
    if (idx === 0) {
      return {
        pourTrajectory: 'full_spiral',
        pourRadiusMax01: 0.85,
        pourHeightCm: 4,
        pourTrajectoryLabel: 'Full Spiral (85%)',
        pourTrajectoryWhy:
          'Spirals all the way out to 4 mm shy of paper ribs so zero dry pockets remain.',
      };
    }
    if (idx === 1 && total >= 3) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.52,
        pourHeightCm: 4.5,
        pourTrajectoryLabel: 'Modified Spiral (52%)',
        pourTrajectoryWhy:
          'Inner 52% spiral agitates the core without driving high-fines particles into paper sidewalls (Gagne).',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 4,
      pourTrajectoryLabel: 'Center Column Finish',
      pourTrajectoryWhy:
        'Steady center finish prevents sidewall fines migration and late-brew stalling.',
    };
  }

  // 7D. Standard Clean Washed / Honey Light-to-Medium Beans — Classic Multi-Stage Progression!
  //     1-2 pours: Full Spiral (88%)
  //     3 pours:   Full Spiral (88%) -> Full/Modified Spiral -> Center Finish (15%)
  //     4 pours:   Full Spiral (88%) -> Full Spiral (88%) -> Modified Spiral (58%) -> Center Finish (15%)
  //     5+ pours:  Full Spiral x2 (88%) -> Modified Spiral (58%) -> Last 2 Pours Center Finish (15%)
  if (total === 1) {
    return {
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.88,
      pourHeightCm: 4.5,
      pourTrajectoryLabel: 'Full Spiral (88%)',
      pourTrajectoryWhy:
        'Spirals all the way out to 88% of the bed rim (4 mm shy of bare paper) for uniform saturation.',
    };
  }

  if (idx === 0) {
    return {
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.88,
      pourHeightCm: 4,
      pourTrajectoryLabel: 'Full Spiral (88%)',
      pourTrajectoryWhy:
        'Spirals all the way out to 4 mm shy of bare paper ribs so every ground blooms evenly.',
    };
  }

  if (total === 2) {
    if (ctx.methodId === 'switch' && ctx.step.valveState === 'closed') {
      return {
        pourTrajectory: 'center_column',
        pourRadiusMax01: 0.18,
        pourHeightCm: 4.5,
        pourTrajectoryLabel: 'Closed-Valve Center Fill',
        pourTrajectoryWhy:
          'Calm center fill tops up the closed Hario Switch immersion bath without splashing fines high up the cone.',
      };
    }
    return {
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.88,
      pourHeightCm: 7,
      pourTrajectoryLabel: 'Full Spiral (88%)',
      pourTrajectoryWhy:
        'Full 88% spiral just below stream breakup height suspends clean washed grounds evenly (Gagne).',
    };
  }

  // Stamped-steel Kalita Wave anti-sag protection on middle pours
  const isSagProneStampedKalita =
    ctx.methodId === 'kalita' &&
    (ctx.kalitaVariant === 'wave_185_steel' ||
      ctx.kalitaVariant === 'wave_155_steel');

  if (total === 3) {
    if (idx === 1) {
      if (ctx.methodId === 'switch' && ctx.step.valveState === 'closed') {
        return {
          pourTrajectory: 'center_column',
          pourRadiusMax01: 0.18,
          pourHeightCm: 4.5,
          pourTrajectoryLabel: 'Closed-Valve Center Fill',
          pourTrajectoryWhy:
            'Calm center fill tops up the closed Hario Switch immersion bath evenly.',
        };
      }
      if (isSagProneStampedKalita) {
        return {
          pourTrajectory: 'modified_spiral',
          pourRadiusMax01: 0.58,
          pourHeightCm: 5.5,
          pourTrajectoryLabel: 'Modified Spiral (58%)',
          pourTrajectoryWhy:
            'Inner two-thirds spiral keeps wet wave pleats lifted clear of the 3 stamped drain holes.',
        };
      }
      return {
        pourTrajectory: 'full_spiral',
        pourRadiusMax01: 0.88,
        pourHeightCm: 8,
        pourTrajectoryLabel: 'Full Spiral (88%)',
        pourTrajectoryWhy:
          'Full 88% outward-inward spiral builds thermal mass and even extraction across the whole bed.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 4.5,
      pourTrajectoryLabel: 'Center Pour Finish',
      pourTrajectoryWhy:
        'Center finish pulls high wall grounds inward and prevents late sidewall bypass.',
    };
  }

  if (total === 4) {
    if (idx === 1) {
      return isSagProneStampedKalita
        ? {
            pourTrajectory: 'modified_spiral',
            pourRadiusMax01: 0.58,
            pourHeightCm: 5.5,
            pourTrajectoryLabel: 'Modified Spiral (58%)',
            pourTrajectoryWhy:
              'Inner two-thirds spiral protects flat wave pleats from sagging over the 3 stamped drain holes.',
          }
        : {
            pourTrajectory: 'full_spiral',
            pourRadiusMax01: 0.88,
            pourHeightCm: 8,
            pourTrajectoryLabel: 'Full Spiral (88%)',
            pourTrajectoryWhy:
              'Full 88% spiral agitates the entire slurry evenly during peak sugar dissolution.',
          };
    }
    if (idx === 2) {
      return {
        pourTrajectory: 'modified_spiral',
        pourRadiusMax01: 0.58,
        pourHeightCm: 6,
        pourTrajectoryLabel: 'Modified Spiral (58%)',
        pourTrajectoryWhy:
          'Tighter 58% inner two-thirds spiral leaves the outer coffee wall undisturbed to curb bypass.',
      };
    }
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 4.5,
      pourTrajectoryLabel: 'Center Pour Finish',
      pourTrajectoryWhy:
        'Center finish pulls high wall grounds inward and prevents late sidewall bypass.',
    };
  }

  // total >= 5 (e.g., Tetsu Kasuya 4:6 5-pour or James Hoffmann 5-pulse):
  // Pulses 0 & 1 = full_spiral (0.88R), middle pulses = modified_spiral (0.58R), last 2 pours = center_column (0.15R)
  if (idx === 1) {
    return isSagProneStampedKalita
      ? {
          pourTrajectory: 'modified_spiral',
          pourRadiusMax01: 0.58,
          pourHeightCm: 5.5,
          pourTrajectoryLabel: 'Modified Spiral (58%)',
          pourTrajectoryWhy:
            'Inner two-thirds spiral protects flat wave pleats from sagging over the 3 stamped drain holes.',
        }
      : {
          pourTrajectory: 'full_spiral',
          pourRadiusMax01: 0.88,
          pourHeightCm: 8,
          pourTrajectoryLabel: 'Full Spiral (88%)',
          pourTrajectoryWhy:
            'Full 88% spiral builds even extraction across the entire bed during the early flavor phase.',
        };
  }

  if (idx >= total - 2) {
    return {
      pourTrajectory: 'center_column',
      pourRadiusMax01: 0.15,
      pourHeightCm: 4.5,
      pourTrajectoryLabel: 'Center Pour Finish',
      pourTrajectoryWhy:
        'Pouring steady down the middle on the final pours drives vertical piston flow without late sidewall bypass.',
    };
  }

  return {
    pourTrajectory: 'modified_spiral',
    pourRadiusMax01: 0.58,
    pourHeightCm: 6,
    pourTrajectoryLabel: 'Modified Spiral (58%)',
    pourTrajectoryWhy:
      'Inner 58% modified spiral extracts the sweet core while leaving the outer 58 to 88% coffee wall intact.',
  };
}

/**
 * Decorate an entire `PourStep[]` schedule with research-backed `Dripper x Bean x Pulse-Stage`
 * pour trajectory metadata (`pourTrajectory`, `pourRadiusMax01`, `pourHeightCm`, `pourTrajectoryLabel`, `pourTrajectoryWhy`).
 */
export function attachRecipePourTrajectories(
  steps: readonly PourStep[],
  options: {
    readonly methodId: BrewMethodId;
    readonly techniqueId?: BrewTechniqueId;
    readonly kalitaVariant?: KalitaVariantId;
    readonly coffee?: PourTrajectoryBeanContext | null;
  },
): PourStep[] {
  const manualIndices: number[] = [];
  steps.forEach((step, idx) => {
    if (isManualPouringStep(options.methodId, step)) {
      manualIndices.push(idx);
    }
  });
  const totalPourPulses = manualIndices.length;
  const pulseRankByStepIdx = new Map<number, number>();
  manualIndices.forEach((stepIdx, rank) => {
    pulseRankByStepIdx.set(stepIdx, rank);
  });

  return steps.map((step, idx) => {
    const rank = pulseRankByStepIdx.get(idx) ?? 0;
    const resolved = resolveStepPourTrajectory({
      methodId: options.methodId,
      techniqueId: options.techniqueId,
      kalitaVariant: options.kalitaVariant,
      step,
      pourPulseIndex: rank,
      totalPourPulses,
      coffee: options.coffee,
    });
    return {
      ...step,
      pourTrajectory: resolved.pourTrajectory,
      pourRadiusMax01: resolved.pourRadiusMax01,
      pourHeightCm: resolved.pourHeightCm,
      pourTrajectoryLabel: resolved.pourTrajectoryLabel,
      pourTrajectoryWhy: resolved.pourTrajectoryWhy,
    };
  });
}
