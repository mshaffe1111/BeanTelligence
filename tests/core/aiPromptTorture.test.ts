/**
 * Messy Real-World AI Prompt & Coffee Entry Torture Suite (S2-CORE-3).
 *
 * Tests realistic pastes from ChatGPT, Claude, Gemini, Perplexity, European roasters,
 * and partial bag-photo OCR snippets to guarantee ZERO crashes, ZERO NaN, honest
 * unknownFlags, and high/medium confidence calibration.
 */

import { describe, expect, it } from 'vitest';
import {
  generateUniversalCoffeePrompt,
  parseBagWeightGrams,
  parseCoffeeAiResponse,
  parseElevationText,
  parsePriceText,
} from '../../src/core';

describe('Universal Web-Searching Prompt Completeness Audit', () => {
  it('instructs any web-connected AI to search the web for EVERY essential field without fluff or guessing', () => {
    const prompt = generateUniversalCoffeePrompt();
    const requiredDirectives = [
      'Search the web',
      'bag photo',
      'Roaster:',
      'Coffee Name:',
      'Origin Country:',
      'Region / Farm:',
      'Process:',
      'Roast Level:',
      'Varietal:',
      'Species:',
      'Single Origin or Blend:',
      'Decaf:',
      'Decaf Process:',
      'Elevation:',
      'Roast Date:',
      'Tasting Notes:',
      'Bag Weight:',
      'Price:',
      'Roaster URL:',
      'write "Unknown"',
      'no extra commentary',
    ];
    for (const token of requiredDirectives) {
      expect(prompt).toContain(token);
    }
  });
});

describe('Messy Real-World AI Reply & Bag OCR Torture Suite', () => {
  it('parses ChatGPT fenced JSON wrapped in chatty preamble and postscript chatter with high confidence', () => {
    const chatgptReply = [
      'Great choice! I checked the official roaster listing and here is everything I found:',
      '',
      '```json',
      JSON.stringify(
        {
          roaster: 'DAK Coffee Roasters',
          coffee_name: 'Finca La Pradera — Gesha Washed Micro-Lot #14 ✨',
          origin: 'Colombia',
          region: 'Huila, Pitalito',
          process: 'Thermal Shock',
          roast_level: 'Nordic light',
          varietal: 'Gesha',
          species: 'Arabica',
          blend: 'Single Origin',
          decaf: false,
          elevation: '1.950–2.150 masl',
          roast_date: '2026-12-18',
          tasting_notes: ['Jasmine', 'White Peach', 'Bergamot'],
          bag_weight: '250g',
          price: '€24,50',
          is_frozen: true,
          frozen_date: '2026-12-22',
          roaster_url: 'https://www.dakcoffeeroasters.com/shop/coffee/la-pradera',
        },
        null,
        2,
      ),
      '```',
      '',
      'Let me know if you want a V60 recipe too!',
    ].join('\n');

    const res = parseCoffeeAiResponse(chatgptReply);
    expect(res.sourceType).toBe('json_block');
    expect(res.confidence).toBe('high');
    expect(res.bag.roaster).toBe('DAK Coffee Roasters');
    expect(res.bag.name).toBe('Finca La Pradera — Gesha Washed Micro-Lot #14 ✨');
    expect(res.bag.name!.length).toBeGreaterThanOrEqual(45);
    expect(res.bag.origin).toBe('Colombia');
    expect(res.bag.region).toBe('Huila, Pitalito');
    expect(res.bag.process).toBe('thermal_shock');
    expect(res.bag.roastLevel).toBe('light');
    expect(res.bag.elevationM).toBe(2050);
    expect(res.bag.elevationClass).toBe('very_high');
    expect(res.bag.roastDate).toBe('2026-12-18');
    expect(res.bag.bagWeightG).toBe(250);
    expect(res.bag.price).toBe(24.5);
    expect(res.bag.currency).toBe('€');
    expect(res.bag.isFrozen).toBe(true);
    expect(res.bag.frozenDate).toBe('2026-12-22');
  });

  it('parses Claude / Perplexity bulleted bold key-value prose with markdown links & inline citations', () => {
    const perplexityReply = [
      'Based on the official roaster page, here are the verified specs:',
      '- **Roaster:** [DAK Coffee Roasters](https://dakcoffeeroasters.com) [1]',
      '- **Coffee Name:** Milky Cake (Co-Ferment Micro-Lot) [1]',
      '- **Origin Country:** Colombia [1, 2]',
      '- **Region / Farm:** Diego Bermudez, Cauca [2]',
      '- **Process:** Thermal Shock Co-Ferment [1]',
      '- **Roast Level:** Light [1]',
      '- **Varietal:** Castillo',
      '- **Elevation:** 1,950–2,150 masl [2]',
      '- **Roast Date:** 12/18/2026',
      '- **Tasting Notes:** Cardamom, pistachio, vanilla cake, honey [1]',
      '- **Bag Weight:** 250g',
      '- **Price:** €19,50',
      '- **Roaster URL:** [Product Page](https://dakcoffeeroasters.com/milky-cake)',
    ].join('\n');

    const res = parseCoffeeAiResponse(perplexityReply);
    expect(res.confidence).toBe('high');
    expect(res.bag.roaster).toBe('DAK Coffee Roasters');
    expect(res.bag.name).toBe('Milky Cake (Co-Ferment Micro-Lot)');
    expect(res.bag.origin).toBe('Colombia');
    expect(res.bag.process).toBe('thermal_shock');
    expect(res.bag.elevationM).toBe(2050);
    expect(res.bag.elevationClass).toBe('very_high');
    expect(res.bag.roastDate).toBe('2026-12-18');
    expect(res.bag.price).toBe(19.5);
    expect(res.bag.currency).toBe('€');
    expect(res.bag.roasterUrl).toBe('https://dakcoffeeroasters.com/milky-cake');
  });

  it('parses ChatGPT / Gemini Markdown Table outputs cleanly', () => {
    const tableReply = [
      '| Field | Value |',
      '| --- | --- |',
      '| **Roaster** | La Cabra |',
      '| **Coffee Name** | Finca El Socorro Maracaturra |',
      '| **Origin Country** | Guatemala |',
      '| **Process** | Washed |',
      '| **Roast Level** | Nordic Light |',
      '| **Varietal** | Maracaturra |',
      '| **Elevation** | 1.850 m |',
      '| **Tasting Notes** | White grape, honeysuckle, pear |',
      '| **Bag Weight** | 250g |',
      '| **Price** | 21,50 EUR |',
    ].join('\n');

    const res = parseCoffeeAiResponse(tableReply);
    expect(res.confidence).toBe('high');
    expect(res.bag.roaster).toBe('La Cabra');
    expect(res.bag.name).toBe('Finca El Socorro Maracaturra');
    expect(res.bag.origin).toBe('Guatemala');
    expect(res.bag.process).toBe('washed');
    expect(res.bag.roastLevel).toBe('light');
    expect(res.bag.elevationM).toBe(1850);
    expect(res.bag.elevationClass).toBe('high');
    expect(res.bag.price).toBe(21.5);
    expect(res.bag.currency).toBe('€');
  });

  it('honestly marks "Not listed on bag", "Unknown (not on bag)", and "N/A" as unknownFlags without inventing fake data', () => {
    const uncertainReply = [
      'Roaster: Neighborhood Coffee Co.',
      'Coffee Name: House Morning Blend',
      'Origin Country: Not listed on bag',
      'Region / Farm: Unknown (not printed on bag)',
      'Process: Not disclosed by roaster',
      'Roast Level: Medium',
      'Varietal: N/A (not shown)',
      'Elevation: Not listed on bag',
      'Roast Date: Not visible on bag',
      'Decaf: No',
      'Tasting Notes: Milk chocolate, toasted almond',
    ].join('\n');

    const res = parseCoffeeAiResponse(uncertainReply);
    expect(res.bag.roaster).toBe('Neighborhood Coffee Co.');
    expect(res.bag.roastLevel).toBe('medium');
    expect(res.bag.origin).toBeUndefined();
    expect(res.bag.region).toBeUndefined();
    expect(res.bag.varietal).toBeUndefined();
    expect(res.bag.roastDate).toBeUndefined();
    expect(res.bag.elevationM).toBeUndefined();
    expect(res.bag.process).toBe('unknown');
    expect(res.bag.unknownFlags?.origin).toBe(true);
    expect(res.bag.unknownFlags?.process).toBe(true);
    expect(res.bag.unknownFlags?.varietal).toBe(true);
    expect(res.bag.unknownFlags?.elevation).toBe(true);
    expect(res.bag.unknownFlags?.roastDate).toBe(true);
  });

  it('handles European comma decimals ("18,5 g", "€18,50") and dot thousands ("2.050 m") accurately', () => {
    expect(parseBagWeightGrams('18,5 g')).toBe(18.5);
    expect(parseBagWeightGrams('250,5 g')).toBe(250.5);
    expect(parseBagWeightGrams('1.000 g')).toBe(1000);
    expect(parseBagWeightGrams('1,5 kg')).toBe(1500);

    expect(parseElevationText('2.050 m')).toEqual({
      elevationM: 2050,
      elevationClass: 'very_high',
      isUnknown: false,
    });
    expect(parseElevationText('1.800–2.000 m')).toEqual({
      elevationM: 1900,
      elevationClass: 'very_high',
      isUnknown: false,
    });

    expect(parsePriceText('€18,50')).toEqual({ price: 18.5, currency: '€' });
    expect(parsePriceText('19,95 EUR')).toEqual({ price: 19.95, currency: '€' });
    expect(parsePriceText('$1,250.00')).toEqual({ price: 1250, currency: '$' });
  });

  it('extracts Sugarcane EA decaf, co-ferment, frozen beans, and accented 55-char names in raw text', () => {
    const raw =
      'Friedhats Amsterdam — Finca El Paraíso — Gesha Co-Ferment Micro-Lot #14 ✨. Colombia, 2.050 m, Sugarcane EA decaf, light roast, stored frozen on 2026-12-10. Notes of passion fruit, jasmine, and brown sugar. 250g / €22,50.';

    const res = parseCoffeeAiResponse(raw);
    expect(res.bag.roaster).toBe('Friedhats Amsterdam');
    expect(res.bag.origin).toBe('Colombia');
    expect(res.bag.elevationM).toBe(2050);
    expect(res.bag.process).toBe('co_ferment');
    expect(res.bag.decaf).toBe(true);
    expect(res.bag.decafProcess).toBe('ea_sugarcane');
    expect(res.bag.roastLevel).toBe('light');
    expect(res.bag.isFrozen).toBe(true);
    expect(res.bag.frozenDate).toBe('2026-12-10');
    expect(res.bag.price).toBe(22.5);
    expect(res.bag.currency).toBe('€');
  });

  it('achieves medium confidence with zero NaN on terse partial bag-photo OCR snippets', () => {
    const ocrSnippet = [
      'SEY COFFEE',
      'FINCA LA PRADERA',
      'COLOMBIA · HUILA',
      'PINK BOURBON · WASHED',
      '1,950 MASL',
      'ROASTED 12/18/26',
      '250G',
    ].join('\n');

    const res = parseCoffeeAiResponse(ocrSnippet);
    expect(res.sourceType).toBe('raw_bag_text');
    expect(res.confidence).toBe('medium');
    expect(res.bag.origin).toBe('Colombia');
    expect(res.bag.varietal).toBe('Pink Bourbon');
    expect(res.bag.process).toBe('washed');
    expect(res.bag.elevationM).toBe(1950);
    expect(res.bag.roastDate).toBe('2026-12-18');
    expect(res.bag.bagWeightG).toBe(250);
  });

  it('S7-M4-CORE-HUMAN-BARISTA-VOICE: parses all 5 messy LLM paste archetypes (2-col GFM table + paired Weight/Price, nested bullets + [1][2] citations, "12 oz / $22.50" -> ~340g + $22.50, "1,950–2,150 masl" -> 2050m, and freeform "Colombia Pink Bourbon — Thermal Shock")', () => {
    // (a) + (c) + (d): 2-column Markdown table (incl. paired Weight / Price cell & elevation range)
    const mdTable = [
      '| Field | Value |',
      '| :--- | :--- |',
      '| **Roaster** | Sey Coffee [1][2] |',
      '| **Coffee Name** | Finca El Diviso |',
      '| **Origin** | Colombia |',
      '| **Varietal** | Pink Bourbon |',
      '| **Process** | Thermal Shock Washed |',
      '| **Roast Level** | Light |',
      '| **Elevation** | 1,950–2,150 masl |',
      '| **Bag Size / Price** | 12 oz / $22.50 |',
      '| **Tasting Notes** | Pink lemonade, white peach, jasmine |',
    ].join('\n');
    const rTable = parseCoffeeAiResponse(mdTable);
    expect(rTable.confidence).toBe('high');
    expect(rTable.bag.roaster).toBe('Sey Coffee');
    expect(rTable.bag.name).toBe('Finca El Diviso');
    expect(rTable.bag.origin).toBe('Colombia');
    expect(rTable.bag.varietal).toBe('Pink Bourbon');
    expect(rTable.bag.process).toBe('thermal_shock');
    expect(rTable.bag.elevationM).toBe(2050);
    expect(rTable.bag.elevationClass).toBe('very_high');
    expect(Math.round(rTable.bag.bagWeightG!)).toBe(340);
    expect(rTable.bag.price).toBe(22.5);
    expect(rTable.bag.currency).toBe('$');

    // (b) + (c) + (d): Nested Markdown bullet list with **Roaster**: ... & adjacent [1][2] / 【1†source】 citations
    const nestedBullets = [
      '* **Verified Coffee Profile**',
      '  * **Roaster**: Onyx Coffee Lab [1][2]',
      '  * **Coffee Name**: Las Lajas Perla Negra [1]',
      '  * **Origin & Terroir**',
      '    + **Origin Country**: Costa Rica [1][2].',
      '    + **Elevation**: 1,950–2,150 masl 【2†L14】',
      '  * **Roast & Processing**',
      '    - **Process**: Natural [1]',
      '    - **Roast Level**: Medium-Light [2]',
      '  * **Packaging**',
      '    ◦ **Bag Weight**: 12 oz / $22.50 [1][2]',
    ].join('\n');
    const rNested = parseCoffeeAiResponse(nestedBullets);
    expect(rNested.confidence).toBe('high');
    expect(rNested.bag.roaster).toBe('Onyx Coffee Lab');
    expect(rNested.bag.name).toBe('Las Lajas Perla Negra');
    expect(rNested.bag.origin).toBe('Costa Rica');
    expect(rNested.bag.process).toBe('natural');
    expect(rNested.bag.roastLevel).toBe('medium_light');
    expect(rNested.bag.elevationM).toBe(2050);
    expect(rNested.bag.elevationClass).toBe('very_high');
    expect(Math.round(rNested.bag.bagWeightG!)).toBe(340);
    expect(rNested.bag.price).toBe(22.5);

    // (e) Freeform prose: "Colombia Pink Bourbon — Thermal Shock" (NEVER sets roaster="Colombia Pink Bourbon" or name="Thermal Shock"!)
    const freeform =
      'Colombia Pink Bourbon — Thermal Shock. Light roast grown at 1,950–2,150 masl. Notes of raspberry, hibiscus, and panela. 12 oz / $22.50.';
    const rFree = parseCoffeeAiResponse(freeform);
    expect(rFree.bag.name).toBe('Colombia Pink Bourbon');
    expect(rFree.bag.roaster).toBeUndefined();
    expect(rFree.bag.origin).toBe('Colombia');
    expect(rFree.bag.varietal).toBe('Pink Bourbon');
    expect(rFree.bag.process).toBe('thermal_shock');
    expect(rFree.bag.roastLevel).toBe('light');
    expect(rFree.bag.elevationM).toBe(2050);
    expect(rFree.bag.elevationClass).toBe('very_high');
    expect(Math.round(rFree.bag.bagWeightG!)).toBe(340);
    expect(rFree.bag.price).toBe(22.5);
  });
});
