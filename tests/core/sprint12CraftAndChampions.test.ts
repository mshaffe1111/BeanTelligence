/**
 * Sprint 12 (`v1.6.0`) Core Science, Non-Placebo Champion Architectures,
 * 20-Year Custom Per-Pulse Tinkering & 6:45 AM Beginner Hospitality Test Suite.
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  applyCustomPourPulses,
  BAG_FLAVOR_PALETTES,
  BREW_METHODS,
  BREW_TECHNIQUES,
  classifyBagFlavorPalette,
  COFFEE_LEARNING_CARDS,
  describeGrindKitchenTexture,
  exportHistoryCsv,
  exportSaveV6Json,
  formatMethodDisplayName,
  formatTechniqueLegacyKey,
  getCoffeeLearningCard,
  getContextualLearningCards,
  getMethodWaterBounds,
  HISTORY_CANONICAL_COLUMNS,
  importSaveData,
  normalizeMethodId,
  normalizeTechniqueId,
  serializeCsv,
  STORAGE_KEYS,
  synthesizeBrewRecipe,
  type BrewMethodId,
  type BrewTechniqueId,
  type CoffeeBag,
} from '../../src/core';

const LIGHT_GESHA_BAG: CoffeeBag = {
  id: 's12-gesha',
  coffeeId: 's12-gesha',
  roaster: 'April Coffee',
  name: 'Finca Hartmann Gesha',
  origin: 'Panama',
  region: 'Volcan',
  varietal: 'Gesha',
  species: 'arabica',
  blend: false,
  roastLevel: 'light',
  process: 'washed',
  decaf: false,
  elevationClass: 'very_high',
  elevationM: 1950,
  roastDate: '2026-12-16',
  bagNotes: ['Jasmine', 'White Tea', 'Bergamot'],
};

describe('Sprint 12 — 25 Modern Specialty Brewers, 14 Non-Placebo Architectures, Per-Pulse Editor & Beginner Hospitality', () => {
  it('registers all 25 brewers with exact geometry bounds, Origami Cone-vs-Wave hydrodynamics, and Deep 27 micro-dose Darcy scaling', () => {
    expect(ALL_BREW_METHOD_IDS).toHaveLength(26);
    const new10: BrewMethodId[] = [
      'orea_v4',
      'origami',
      'april',
      'fellow_stagg_x',
      'cafec_deep_27',
      'timemore_b75',
      'nextlevel_pulsar',
      'ceado_hoop',
      'fellow_aiden',
      'flair_58',
    ];
    for (const mid of new10) {
      expect(ALL_BREW_METHOD_IDS).toContain(mid);
      const spec = BREW_METHODS[mid];
      expect(spec.name.length).toBeGreaterThan(3);
      const bounds = getMethodWaterBounds(mid);
      expect(bounds.defaultG).toBeGreaterThanOrEqual(bounds.minG);
      expect(bounds.defaultG).toBeLessThanOrEqual(bounds.maxG);
      expect(normalizeMethodId(formatMethodDisplayName(mid))).toBe(mid);
    }

    // 1. Origami Dripper: Conical paper_cone vs Kalita Wave paper_flat shifts grind, time, and EY!
    const origamiCone = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'origami',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      filterMedium: 'paper_cone',
      brewDate: '2026-12-30',
    });
    const origamiWave = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'origami',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      filterMedium: 'paper_flat',
      brewDate: '2026-12-30',
    });
    expect(origamiWave.grindUm).toBeGreaterThan(origamiCone.grindUm + 35);
    expect(origamiWave.totalTimeS).toBeGreaterThan(origamiCone.totalTimeS + 10);
    expect(
      origamiWave.reasons.some((r) =>
        /Origami 20-Rib Wave vs\. Cone/i.test(r.factor),
      ),
    ).toBe(true);

    // 2. Cafec Deep 27: 6g micro-dose builds tall 27° column without extreme over-fining; >15g warns cleanly
    const deep27At6g = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'cafec_deep_27',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      targetDoseG: 6,
      targetWaterG: 96,
      brewDate: '2026-12-30',
    });
    const deep27At8g = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'cafec_deep_27',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      targetDoseG: 8,
      targetWaterG: 128,
      brewDate: '2026-12-30',
    });
    expect(Math.abs(deep27At6g.grindUm - deep27At8g.grindUm)).toBeLessThanOrEqual(
      12,
    );

    const deep27Overloaded = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'cafec_deep_27',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      targetDoseG: 19,
      brewDate: '2026-12-30',
    });
    expect(
      deep27Overloaded.warnings.some((w) => /15g max/i.test(w)),
    ).toBe(true);

    // 3. Fellow Aiden & Flair 58 set usesGooseneckKettle === false and kettleFill.applicable === false
    expect(BREW_METHODS.fellow_aiden.usesGooseneckKettle).toBe(false);
    expect(BREW_METHODS.flair_58.usesGooseneckKettle).toBe(false);
    const flairRec = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'flair_58',
      techniqueId: 'standard',
      grinderId: '1zpresso-jx-pro',
      brewDate: '2026-12-30',
    });
    expect(flairRec.kettleFill?.applicable).toBe(false);
    expect(flairRec.expectedYieldG).toBeCloseTo(flairRec.waterG, 1);
    expect(flairRec.predictedTdsPct).toBeGreaterThanOrEqual(6.0);
  });

  it('proves ZERO PLACEBO TECHNIQUES: every single one of the 14 techniques shifts >= 3 physical outputs vs standard on its host brewer', () => {
    expect(ALL_BREW_TECHNIQUE_IDS).toHaveLength(14);

    const techniqueHostMap: Array<[BrewTechniqueId, BrewMethodId]> = [
      ['pulse', 'v60'],
      ['flash', 'v60'],
      ['iceafter', 'v60'],
      ['hoffmann', 'v60'],
      ['hedrick_121', 'v60'],
      ['rao_two_pour', 'v60'],
      ['osmotic_flow', 'v60'],
      ['april_50_50', 'kalita'],
      ['gagne_zero_bypass', 'nextlevel_pulsar'],
      ['aeropress_inverted', 'aeropress'],
      ['aeropress_prismo', 'aeropress'],
      ['espresso_turbo', 'espresso'],
      ['espresso_blooming', 'flair_58'],
    ];

    for (const [tid, hostMethod] of techniqueHostMap) {
      expect(BREW_TECHNIQUES[tid].compatibleMethods).toContain(hostMethod);
      expect(normalizeTechniqueId(formatTechniqueLegacyKey(tid))).toBe(tid);

      const std = synthesizeBrewRecipe({
        coffee: LIGHT_GESHA_BAG,
        methodId: hostMethod,
        techniqueId: 'standard',
        grinderId: '1zpresso-jx-pro',
        brewDate: '2026-12-30',
      });
      const alt = synthesizeBrewRecipe({
        coffee: LIGHT_GESHA_BAG,
        methodId: hostMethod,
        techniqueId: tid,
        grinderId: '1zpresso-jx-pro',
        brewDate: '2026-12-30',
      });

      const changedMetrics: string[] = [];
      if (alt.grindUm !== std.grindUm) changedMetrics.push('grindUm');
      if (alt.tempF !== std.tempF) changedMetrics.push('tempF');
      if (alt.ratio !== std.ratio) changedMetrics.push('ratio');
      if (alt.totalTimeS !== std.totalTimeS) changedMetrics.push('totalTimeS');
      if (alt.steps.length !== std.steps.length) {
        changedMetrics.push('steps.length');
      }
      if (
        alt.steps.map((s) => s.pourWaterG).join(',') !==
        std.steps.map((s) => s.pourWaterG).join(',')
      ) {
        changedMetrics.push('stepSplits');
      }
      if (
        alt.predictedEyPct !== std.predictedEyPct ||
        alt.predictedTdsPct !== std.predictedTdsPct
      ) {
        changedMetrics.push('predictedEyOrTds');
      }

      expect(
        changedMetrics.length,
        `${tid} on ${hostMethod} shifted only [${changedMetrics.join(', ')}]`,
      ).toBeGreaterThanOrEqual(3);
    }

    // Specific signature physics proofs:
    // - Hedrick 1-2-1 has a full ~120s 2-minute degassing bloom
    const hedrick = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'v60',
      techniqueId: 'hedrick_121',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(hedrick.steps[0]!.endTimeS).toBe(120);

    // - Cameron & Hendon 6-Bar Turbo Shot is coarser, faster (~16s), and longer ratio than 9-bar Standard Espresso
    const espStd = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'espresso',
      techniqueId: 'standard',
      grinderId: '1zpresso-jx-pro',
      brewDate: '2026-12-30',
    });
    const espTurbo = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'espresso',
      techniqueId: 'espresso_turbo',
      grinderId: '1zpresso-jx-pro',
      brewDate: '2026-12-30',
    });
    expect(espTurbo.grindUm).toBeGreaterThan(espStd.grindUm + 50);
    expect(espTurbo.totalTimeS).toBeLessThanOrEqual(19);
    expect(espTurbo.ratio).toBeGreaterThan(espStd.ratio + 0.4);

    // - Fellow Prismo concentrate pulls a compact ~1:3.2 shot
    const prismo = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'aeropress',
      techniqueId: 'aeropress_prismo',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(prismo.ratio).toBeCloseTo(3.2, 1);
    expect(prismo.grindUm).toBeLessThan(420);
  });

  it('recomputes custom 20-year experimenter per-pulse schedules via applyCustomPourPulses with boil-point safety and EY/TDS mass conservation', () => {
    const denverV60 = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      targetDoseG: 15,
      targetWaterG: 240,
      altitudeFt: 5280, // Denver ~94.6°C boil
      brewDate: '2026-12-30',
    });

    const customized = applyCustomPourPulses(
      denverV60,
      [
        {
          label: 'Samo RT Bloom',
          waterDeltaG: 45,
          startS: 0,
          durationS: 45,
          tempC: 24,
          agitation: 'gentle',
        },
        {
          label: 'Hot Extraction Pulse 1',
          waterDeltaG: 80,
          startS: 45,
          durationS: 35,
          tempC: 98, // exceeds Denver boil -> must clamp <= 94.3°C!
          agitation: 'active',
        },
        {
          label: 'Sweet Pulse 2',
          waterDeltaG: 75,
          startS: 80,
          durationS: 35,
          tempC: 92,
        },
        {
          label: 'Cool Tail Pulse 3',
          waterDeltaG: 70,
          startS: 115,
          durationS: 55,
          tempC: 86,
          note: 'center stream',
        },
      ],
      'C',
    );

    expect(customized.hasCustomPulses).toBe(true);
    expect(customized.wasBoilCapped).toBe(true);
    expect(customized.tempC).toBeLessThan(denverV60.altitudeBoilCapC);
    expect(customized.hotWaterG).toBe(270);
    expect(customized.waterG).toBe(270);
    expect(customized.ratio).toBe(18);
    expect(customized.totalTimeS).toBe(170);
    expect(customized.steps.map((s) => s.index)).toEqual([0, 1, 2, 3]);
    expect(customized.steps[3]?.cumulativeWaterG).toBe(270);
    expect(customized.predictedEyPct).not.toBe(denverV60.predictedEyPct);
    expect(JSON.stringify(customized)).not.toContain('—');
  });

  it('delivers warm beginner kitchen grind analogies, contextual "What\'s this?" learning cards, DAK/Onyx flavor palettes, and lossless 25-brewer CSV round-trip', () => {
    // 1. Kitchen grind analogies across Turkish -> Espresso -> Pour-Over -> French Press -> Cold Brew
    expect(describeGrindKitchenTexture(160)).toContain('powdered sugar');
    expect(describeGrindKitchenTexture(255)).toContain('espresso sugar');
    expect(describeGrindKitchenTexture(650)).toContain('table salt');
    expect(describeGrindKitchenTexture(1050)).toContain('kosher salt');
    expect(describeGrindKitchenTexture(1200)).toContain('cracked sea salt');

    // 2. Beginner "What's this?" learning cards (zero em-dashes, Honey explains zero bee honey!)
    expect(COFFEE_LEARNING_CARDS.length).toBeGreaterThanOrEqual(10);
    for (const card of COFFEE_LEARNING_CARDS) {
      expect(card.warmExplanation.length).toBeGreaterThan(40);
      expect(card.masterNote.length).toBeGreaterThan(40);
      expect(`${card.plainTitle} ${card.warmExplanation} ${card.masterNote}`).not.toContain('—');
    }
    const honeyCard = getCoffeeLearningCard('process_honey')!;
    expect(honeyCard.plainTitle).toMatch(/Zero Bee Honey/i);

    const pulsarRec = synthesizeBrewRecipe({
      coffee: { ...LIGHT_GESHA_BAG, process: 'honey', roastDate: '2026-12-28' },
      methodId: 'nextlevel_pulsar',
      techniqueId: 'gagne_zero_bypass',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(pulsarRec.grindTextureAnalogy).toBeDefined();
    const contextual = getContextualLearningCards(
      { ...LIGHT_GESHA_BAG, process: 'honey' },
      pulsarRec,
    );
    expect(contextual.map((c) => c.id)).toContain('process_honey');
    expect(contextual.map((c) => c.id)).toContain('zero_bypass');
    expect(contextual.map((c) => c.id)).toContain('peak_rest_days');

    // 3. All 6 DAK/Onyx dynamic flavor palettes classify accurately
    expect(Object.keys(BAG_FLAVOR_PALETTES)).toHaveLength(6);
    expect(
      classifyBagFlavorPalette({ bagNotes: ['Blueberry', 'Hibiscus'] })
        .familyId,
    ).toBe('berry_rose');
    expect(
      classifyBagFlavorPalette({ bagNotes: ['Blood Orange', 'Yuzu'] }).familyId,
    ).toBe('citrus_apricot');
    expect(
      classifyBagFlavorPalette(LIGHT_GESHA_BAG).familyId,
    ).toBe('floral_sage');
    expect(
      classifyBagFlavorPalette({ bagNotes: ['Dark Chocolate', 'Hazelnut'] })
        .familyId,
    ).toBe('cacao_hazelnut');
    expect(
      classifyBagFlavorPalette({
        process: 'thermal_shock',
        bagNotes: ['Red Wine', 'Cardamom'],
      }).familyId,
    ).toBe('spiced_terracotta');
    expect(
      classifyBagFlavorPalette({ bagNotes: ['Mango', 'White Peach'] }).familyId,
    ).toBe('tropical_coral');

    // 4. Lossless CSV & v6 JSON round-trip for new Sprint 12 brewers & champion techniques
    const csv = serializeCsv(HISTORY_CANONICAL_COLUMNS, [
      {
        schema_version: '6.0',
        id: 's12-row-1',
        coffee_id: 's12-gesha',
        saved_at: '2026-12-30T15:00:00.000Z',
        cupping_date: '2026-12-30',
        mode: 'single_cup',
        roaster: 'April Coffee',
        coffee_name: 'Finca Hartmann Gesha',
        origin: 'Panama',
        process: 'Washed',
        roast_level: 'Light',
        brew_method: 'NextLevel Pulsar',
        brew_technique: 'gagne_zero_bypass',
        brew_dose_g: '20',
        brew_water_g: '340',
        score_kind: 'quick',
        my_rating_stars: '5',
      },
      {
        schema_version: '6.0',
        id: 's12-row-2',
        coffee_id: 's12-gesha',
        saved_at: '2026-12-30T16:00:00.000Z',
        cupping_date: '2026-12-30',
        mode: 'single_cup',
        roaster: 'April Coffee',
        coffee_name: 'Finca Hartmann Gesha',
        origin: 'Panama',
        process: 'Washed',
        roast_level: 'Light',
        brew_method: 'Flair 58 Lever',
        brew_technique: 'espresso_blooming',
        brew_dose_g: '18',
        brew_water_g: '47',
        score_kind: 'quick',
        my_rating_stars: '5',
      },
    ]);

    const snap = importSaveData(
      JSON.stringify({
        schema: 'beantelligence-save-v6',
        version: 6,
        exportedAt: '2026-12-30T16:05:00.000Z',
        keys: { [STORAGE_KEYS.history]: csv },
        extraKeys: {},
      }),
    );
    expect(snap.tastings[0]?.brew.methodId).toBe('nextlevel_pulsar');
    expect(snap.tastings[0]?.brew.techniqueId).toBe('gagne_zero_bypass');
    expect(snap.tastings[1]?.brew.methodId).toBe('flair_58');
    expect(snap.tastings[1]?.brew.techniqueId).toBe('espresso_blooming');

    const roundTripped = importSaveData(exportSaveV6Json(snap));
    expect(exportHistoryCsv(roundTripped)).toBe(exportHistoryCsv(snap));
  });

  it('BT-144, BT-145A & BT-145B: rescues AeroPress + Prismo 218g dose explosion, enforces maxDoseG across all 121 pairs, guarantees 0g integer pour-step sum drift, and uses authentic Flair 58 lever & Fellow Aiden PID showerhead prose', () => {
    // 1. BT-144: AeroPress (218g carryover OR default) + Fellow Prismo NEVER outputs 69.9g dose!
    const prismoFrom218 = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'aeropress',
      techniqueId: 'aeropress_prismo',
      targetWaterG: 218,
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(prismoFrom218.doseG).toBeGreaterThanOrEqual(15);
    expect(prismoFrom218.doseG).toBeLessThanOrEqual(24);
    expect(prismoFrom218.waterG).toBeGreaterThanOrEqual(48);
    expect(prismoFrom218.waterG).toBeLessThanOrEqual(78);

    const prismoDefault = synthesizeBrewRecipe({
      coffee: LIGHT_GESHA_BAG,
      methodId: 'aeropress',
      techniqueId: 'aeropress_prismo',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(prismoDefault.doseG).toBeGreaterThanOrEqual(15);
    expect(prismoDefault.doseG).toBeLessThanOrEqual(24);
    expect(prismoDefault.waterG).toBeGreaterThanOrEqual(48);
    expect(prismoDefault.waterG).toBeLessThanOrEqual(78);

    // 2. BT-144 + BT-145B: Across ALL 121 compatible (method x technique) pairs at BOTH default water AND 288g carryover:
    //    - doseG <= method.maxDoseG
    //    - every step.pourWaterG & step.cumulativeWaterG is an exact integer
    //    - sum(steps.pourWaterG) === Math.round(expectedTotal) with 0g drift!
    //    - gram numbers printed in step instructions match reconciled integers 100%
    let checkedPairs = 0;
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const spec = BREW_METHODS[methodId];
      expect(spec.maxDoseG, `${methodId} must define maxDoseG`).toBeDefined();

      for (const techniqueId of spec.supportsTechniques) {
        checkedPairs++;
        for (const requestedWater of [undefined, 288] as const) {
          const rec = synthesizeBrewRecipe({
            coffee: LIGHT_GESHA_BAG,
            methodId,
            techniqueId,
            targetWaterG: requestedWater,
            grinderId: '1zpresso-jx-pro',
            brewDate: '2026-12-30',
          });

          const ctx = `${methodId}/${techniqueId}@${requestedWater ?? 'default'}`;
          expect(rec.doseG, ctx).toBeLessThanOrEqual(spec.maxDoseG!);
          if (techniqueId === 'aeropress_prismo') {
            expect(rec.doseG, ctx).toBeLessThanOrEqual(24);
            expect(rec.waterG, ctx).toBeLessThanOrEqual(78);
          }

          const isEsp =
            methodId === 'espresso' ||
            methodId === 'flair_58' ||
            methodId === 'philips5500';
          const expectedPourSum = Math.round(
            isEsp ? rec.expectedYieldG : rec.hotWaterG,
          );

          let runningIntSum = 0;
          for (const step of rec.steps) {
            expect(
              Number.isInteger(step.pourWaterG),
              `${ctx} step ${step.index} pourWaterG=${step.pourWaterG}`,
            ).toBe(true);
            expect(
              Number.isInteger(step.cumulativeWaterG),
              `${ctx} step ${step.index} cumulativeWaterG=${step.cumulativeWaterG}`,
            ).toBe(true);

            runningIntSum += step.pourWaterG;
            if (!step.isIceStep) {
              expect(step.cumulativeWaterG, ctx).toBe(runningIntSum);
            }

            if (step.pourWaterG > 0) {
              // Either the exact integer pourWaterG itself OR April 30/70 sub-split integers (c + m === pourWaterG) appear in instruction!
              const mentionsDirect = step.instruction.includes(
                `${step.pourWaterG}g`,
              );
              const split30 = Math.round(step.pourWaterG * 0.3);
              const split70 = step.pourWaterG - split30;
              const mentionsSplit =
                step.instruction.includes(`${split30}g`) &&
                step.instruction.includes(`${split70}g`);
              expect(
                mentionsDirect || mentionsSplit,
                `${ctx} step ${step.index} (${step.pourWaterG}g -> ${step.cumulativeWaterG}g): "${step.instruction}"`,
              ).toBe(true);
            }
          }

          expect(runningIntSum, `${ctx} 0g integer pour sum`).toBe(
            expectedPourSum,
          );
        }
      }
    }
    expect(checkedPairs).toBe(123);

    // Explicit V60 288g checks from QA report (Hoffmann 5-Pulse, Kasuya 4:6, Osmotic Flow === 288g, NEVER 290g or 287g!)
    for (const tid of ['hoffmann', 'pulse', 'osmotic_flow'] as const) {
      const v288 = synthesizeBrewRecipe({
        coffee: LIGHT_GESHA_BAG,
        methodId: 'v60',
        techniqueId: tid,
        targetWaterG: 288,
        grinderId: 'comandante-c40',
        brewDate: '2026-12-30',
      });
      expect(v288.hotWaterG).toBe(288);
      const stepSum = v288.steps.reduce((s, st) => s + st.pourWaterG, 0);
      expect(stepSum).toBe(288);
    }

    // 3. BT-145A: Flair 58 NEVER mentions "spiral" or gooseneck pouring across any compatible technique;
    //    Fellow Aiden uses automated PID showerhead pulse wording across all 6 compatible techniques!
    for (const tid of BREW_METHODS.flair_58.supportsTechniques) {
      const flair = synthesizeBrewRecipe({
        coffee: LIGHT_GESHA_BAG,
        methodId: 'flair_58',
        techniqueId: tid,
        grinderId: '1zpresso-jx-pro',
        brewDate: '2026-12-30',
      });
      const allCopy = [
        flair.prepTip ?? '',
        ...flair.steps.map(
          (s) => `${s.label} ${s.instruction} ${s.agitationCue ?? ''}`,
        ),
      ].join(' ');
      expect(allCopy, `flair_58/${tid}`).not.toMatch(/spiral|gooseneck/i);
      expect(allCopy, `flair_58/${tid}`).toMatch(/lever|cylinder|bar/i);
    }

    for (const tid of BREW_METHODS.fellow_aiden.supportsTechniques) {
      const aiden = synthesizeBrewRecipe({
        coffee: LIGHT_GESHA_BAG,
        methodId: 'fellow_aiden',
        techniqueId: tid,
        grinderId: 'fellow-ode-gen2',
        brewDate: '2026-12-30',
      });
      const allCopy = [
        aiden.prepTip ?? '',
        ...aiden.steps.map(
          (s) => `${s.label} ${s.instruction} ${s.agitationCue ?? ''}`,
        ),
      ].join(' ');
      expect(allCopy, `fellow_aiden/${tid}`).not.toMatch(
        /spiral|rao spin|gooseneck/i,
      );
      expect(allCopy, `fellow_aiden/${tid}`).toMatch(/Aiden|showerhead|PID/i);
    }
  });
});
