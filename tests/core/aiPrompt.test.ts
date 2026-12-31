import { describe, expect, it } from 'vitest';
import {
  BREW_METHOD_LIST,
  BREW_TECHNIQUE_LIST,
  GRINDER_PROFILES,
  learnPreferences,
  summarizeQuickTaste,
  type TastingRecord,
} from '../../src/core';
import {
  generateUniversalCoffeePrompt,
  parseBagWeightGrams,
  parseCoffeeAiResponse,
  parseElevationText,
  parsePriceText,
  parseRoastDateIso,
} from '../../src/core/aiPrompt';

describe('Universal Web-Searching AI Coffee Prompt Generator', () => {
  it('generates a universal prompt supporting either bag photo OR name + roaster', () => {
    const prompt = generateUniversalCoffeePrompt();
    expect(prompt).toContain('Search the web');
    expect(prompt).toContain('bag photo');
    expect(prompt).toContain('Roaster:');
    expect(prompt).toContain('Process:');
    expect(prompt).toContain('Roast Level:');
    expect(prompt).toContain('Elevation:');
    expect(prompt).toContain('Decaf Process:');
    expect(prompt).toContain('write "Unknown"');
  });

  it('pre-fills coffee name, roaster, and extra hint when provided', () => {
    const prompt = generateUniversalCoffeePrompt({
      roaster: 'Sey Coffee',
      coffeeName: 'Finca La Pradera Pink Bourbon',
      extraHint: 'Light filter roast bought in December',
    });
    expect(prompt).toContain('Roaster / Brand: Sey Coffee');
    expect(prompt).toContain('Coffee Name: Finca La Pradera Pink Bourbon');
    expect(prompt).toContain('Extra Info: Light filter roast bought in December');
  });

  it('tailors instructions for bag_photo and name_lookup modes', () => {
    const photoPrompt = generateUniversalCoffeePrompt({ mode: 'bag_photo' });
    expect(photoPrompt).toContain('attached coffee bag photo');
    expect(
      generateUniversalCoffeePrompt({ mode: 'photo' as unknown as 'bag_photo' }),
    ).toContain('attached coffee bag photo');

    const namePrompt = generateUniversalCoffeePrompt({ mode: 'name_lookup' });
    expect(namePrompt).toContain('TYPE ROASTER + COFFEE NAME');
  });

  it('S7-M4: emits zero em-dashes across prompts, parser warnings, methods, techniques, grinders, quick summary, and preference summary', () => {
    for (const mode of ['either', 'bag_photo', 'name_lookup'] as const) {
      expect(generateUniversalCoffeePrompt({ mode })).not.toContain('—');
    }
    const partial = parseCoffeeAiResponse('Roaster: Test\nCoffee Name: Lot 1');
    for (const w of partial.warnings) {
      expect(w).not.toContain('—');
    }
    for (const m of BREW_METHOD_LIST) {
      expect(m.description).not.toContain('—');
      expect(m.scienceNote).not.toContain('—');
      expect(m.character).not.toContain('—');
    }
    for (const t of BREW_TECHNIQUE_LIST) {
      expect(t.description).not.toContain('—');
    }
    for (const g of GRINDER_PROFILES) {
      expect(g.notes ?? '').not.toContain('—');
    }
    expect(
      summarizeQuickTaste({
        ratingStars: 3.5,
        flavorsLiked: [],
        flavorsNotLiked: [],
      }).headline,
    ).not.toContain('—');
    expect(learnPreferences([]).summary).not.toContain('—');
    const neutralTasting: TastingRecord = {
      id: 't-1',
      coffeeId: 'c-1',
      schemaVersion: '6.0',
      savedAt: '2026-12-30T10:00:00Z',
      cuppingDate: '2026-12-30',
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: 'Roaster',
        coffeeName: 'Lot',
        origin: '',
        process: 'unknown',
        processRaw: '',
        roastLevel: 'unknown',
        roastLevelRaw: '',
        elevationClass: 'unknown',
        elevationClassRaw: '',
        decaf: false,
      },
      brew: { methodId: 'v60', methodRaw: 'V60', techniqueId: 'standard', attempt: 1 },
      quick: { ratingStars: 3.0, flavorsLiked: [], flavorsNotLiked: [] },
      cva: {
        flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
        sectionNotes: {},
        aromaVials: [],
        aromaKit: [],
      },
      dialIn: { locked: false },
      rawExtra: {},
    };
    expect(learnPreferences([neutralTasting]).summary).not.toContain('—');
  });
});

describe('Resilient AI Coffee Response & Raw Bag Text Parser (>=18 cases)', () => {
  it('parses a clean structured AI reply inside markdown code fences', () => {
    const reply = [
      'Here are the verified details:',
      '```text',
      'Roaster: Onyx Coffee Lab',
      'Coffee Name: Ethiopia Worka Sakaro',
      'Origin Country: Ethiopia',
      'Region / Farm: Gedeb, Yirgacheffe',
      'Process: Washed',
      'Roast Level: Light',
      'Varietal: Ethiopian Heirloom',
      'Species: Arabica',
      'Single Origin or Blend: Single Origin',
      'Decaf: No',
      'Decaf Process: None',
      'Elevation: 1950-2100m',
      'Roast Date: 2026-12-18',
      'Tasting Notes: Jasmine, White Peach, Bergamot, Honey',
      'Bag Weight: 10 oz',
      'Price: $23.50',
      'Roaster URL: https://onyxcoffeelab.com/products/ethiopia-worka',
      '```',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.sourceType).toBe('structured_ai');
    expect(res.confidence).toBe('high');
    expect(res.bag.roaster).toBe('Onyx Coffee Lab');
    expect(res.bag.name).toBe('Ethiopia Worka Sakaro');
    expect(res.bag.origin).toBe('Ethiopia');
    expect(res.bag.region).toBe('Gedeb, Yirgacheffe');
    expect(res.bag.process).toBe('washed');
    expect(res.bag.roastLevel).toBe('light');
    expect(res.bag.varietal).toBe('Ethiopian Heirloom');
    expect(res.bag.species).toBe('arabica');
    expect(res.bag.blend).toBe(false);
    expect(res.bag.decaf).toBe(false);
    expect(res.bag.elevationM).toBe(2025);
    expect(res.bag.elevationClass).toBe('very_high');
    expect(res.bag.roastDate).toBe('2026-12-18');
    expect(res.bag.bagNotes).toEqual(['Jasmine', 'White Peach', 'Bergamot', 'Honey']);
    expect(res.bag.bagWeightG).toBeCloseTo(283.5, 1);
    expect(res.bag.price).toBe(23.5);
    expect(res.bag.currency).toBe('$');
    expect(res.bag.roasterUrl).toBe('https://onyxcoffeelab.com/products/ethiopia-worka');
  });

  it('handles markdown bold keys, bullet lists, and Perplexity-style [1] inline citations', () => {
    const reply = [
      '- **Roaster:** Black & White Coffee Roasters [1]',
      '- **Coffee Name:** The Future — Fruit Punch [1, 2]',
      '- **Origin Country:** Colombia',
      '- **Process:** Co-Ferment (verified per roaster)',
      '- **Roast Level:** Medium-Light [2]',
      '- **Elevation:** 1,750 masl [1]',
      '- **Tasting Notes:** Tropical punch, watermelon candy, hibiscus',
      '- **Bag Weight:** 340g',
      '- **Price:** $26.00',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.bag.roaster).toBe('Black & White Coffee Roasters');
    expect(res.bag.name).toBe('The Future — Fruit Punch');
    expect(res.bag.process).toBe('co_ferment');
    expect(res.bag.roastLevel).toBe('medium_light');
    expect(res.bag.elevationM).toBe(1750);
    expect(res.bag.elevationClass).toBe('high');
    expect(res.bag.bagWeightG).toBe(340);
    expect(res.bag.price).toBe(26);
  });

  it('maps explicit "Unknown", "Not listed", and "N/A" into unknownFlags with ZERO NaN values', () => {
    const reply = [
      'Roaster: Local Micro Roaster',
      'Coffee Name: Mystery House Lot',
      'Origin Country: Unknown',
      'Process: Not listed',
      'Roast Level: Medium',
      'Varietal: N/A',
      'Elevation: Unknown',
      'Roast Date: Not visible',
      'Decaf: No',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.bag.roaster).toBe('Local Micro Roaster');
    expect(res.bag.roastLevel).toBe('medium');
    expect(res.bag.process).toBe('unknown');
    expect(res.bag.elevationM).toBeUndefined();
    expect(res.bag.elevationClass).toBe('unknown');
    expect(res.bag.roastDate).toBeUndefined();
    expect(res.bag.unknownFlags?.origin).toBe(true);
    expect(res.bag.unknownFlags?.process).toBe(true);
    expect(res.bag.unknownFlags?.elevation).toBe(true);
    expect(res.bag.unknownFlags?.roastDate).toBe(true);
    expect(res.bag.unknownFlags?.varietal).toBe(true);
    expect(res.unknownFields).toContain('elevation');
    expect(res.unknownFields).toContain('process');
  });

  it('parses JSON blocks embedded inside conversational AI prose', () => {
    const reply = `Sure! Here is the structured JSON I found:\n\`\`\`json\n${JSON.stringify({
      roaster: 'Dak Coffee Roasters',
      coffee_name: 'Milky Cake',
      origin: 'Colombia',
      process: 'Thermal Shock',
      roast_level: 'Light',
      varietal: 'Castillo',
      elevation: '1900m',
      tasting_notes: ['Cardamom', 'Pistachio', 'Vanilla Cake'],
      bag_weight: '250g',
      price: '€19.50',
      decaf: false,
    })}\n\`\`\`\nEnjoy your brew!`;

    const res = parseCoffeeAiResponse(reply);
    expect(res.sourceType).toBe('json_block');
    expect(res.confidence).toBe('high');
    expect(res.bag.roaster).toBe('Dak Coffee Roasters');
    expect(res.bag.name).toBe('Milky Cake');
    expect(res.bag.process).toBe('thermal_shock');
    expect(res.bag.elevationM).toBe(1900);
    expect(res.bag.elevationClass).toBe('very_high');
    expect(res.bag.bagNotes).toEqual(['Cardamom', 'Pistachio', 'Vanilla Cake']);
    expect(res.bag.price).toBe(19.5);
    expect(res.bag.currency).toBe('€');
  });

  it('parses messy raw pasted roaster webpage text without key-value formatting', () => {
    const rawWebCopy =
      'Heart Roasters — Kenya Nyeri Kamwangi. Fully washed SL28 and SL34 grown at 1,800 - 1,900 masl. Light roast. Notes of blackcurrant, grapefruit, and cane sugar. Roasted on Dec 14, 2026. 12 oz bag, $24.00.';

    const res = parseCoffeeAiResponse(rawWebCopy);
    expect(res.sourceType).toBe('raw_bag_text');
    expect(res.bag.roaster).toBe('Heart Roasters');
    expect(res.bag.name).toBe('Kenya Nyeri Kamwangi');
    expect(res.bag.origin).toBe('Kenya');
    expect(res.bag.process).toBe('washed');
    expect(res.bag.roastLevel).toBe('light');
    expect(res.bag.varietal).toContain('SL28');
    expect(res.bag.varietal).toContain('SL34');
    expect(res.bag.elevationM).toBe(1850);
    expect(res.bag.elevationClass).toBe('high');
    expect(res.bag.bagNotes).toEqual(['blackcurrant', 'grapefruit', 'cane sugar']);
    expect(res.bag.roastDate).toBe('2026-12-14');
    expect(res.bag.bagWeightG).toBeCloseTo(340.2, 1);
    expect(res.bag.price).toBe(24);
  });

  it('correctly detects EA Sugarcane Decaf vs Swiss Water Decaf vs Non-Decaf', () => {
    const ea = parseCoffeeAiResponse(
      'Roaster: Counter Culture\nCoffee Name: Slow Motion\nOrigin: Colombia\nDecaf: Yes\nDecaf Process: EA Sugarcane\nRoast Level: Medium',
    );
    expect(ea.bag.decaf).toBe(true);
    expect(ea.bag.decafProcess).toBe('ea_sugarcane');

    const sw = parseCoffeeAiResponse(
      'Verve Coffee — Vancouver Decaf. Swiss Water decaffeinated Guatemala medium-dark roast. 12 oz.',
    );
    expect(sw.bag.decaf).toBe(true);
    expect(sw.bag.decafProcess).toBe('swiss_water');
    expect(sw.bag.roastLevel).toBe('medium_dark');

    const nonDecaf = parseCoffeeAiResponse(
      'Roaster: Metric\nCoffee Name: Regular Washed\nDecaf: Non-decaf\nRoast Level: Light',
    );
    expect(nonDecaf.bag.decaf).toBe(false);
    expect(nonDecaf.bag.decafProcess).toBe('none');
  });

  it('converts feet and ranges accurately in parseElevationText', () => {
    const ftRange = parseElevationText('5,500 - 6,500 ft');
    expect(ftRange.elevationM).toBe(1829);
    expect(ftRange.elevationClass).toBe('high');

    const mSingle = parseElevationText('1,250 masl');
    expect(mSingle.elevationM).toBe(1250);
    expect(mSingle.elevationClass).toBe('mid');

    const low = parseElevationText('900m');
    expect(low.elevationM).toBe(900);
    expect(low.elevationClass).toBe('low');

    const unk = parseElevationText('Not disclosed');
    expect(unk.isUnknown).toBe(true);
    expect(unk.elevationM).toBeUndefined();
  });

  it('parses bag weight units (g, oz, lb, kg, dual-unit strings)', () => {
    expect(parseBagWeightGrams('250g')).toBe(250);
    expect(parseBagWeightGrams('12 oz (340g)')).toBe(340);
    expect(parseBagWeightGrams('10 oz')).toBeCloseTo(283.5, 1);
    expect(parseBagWeightGrams('1 lb')).toBeCloseTo(453.6, 1);
    expect(parseBagWeightGrams('1 kg')).toBe(1000);
    expect(parseBagWeightGrams('Unknown')).toBeUndefined();
  });

  it('parses prices across currencies ($ / € / £ / USD / EUR / bare numbers)', () => {
    expect(parsePriceText('$21.95')).toEqual({ price: 21.95, currency: '$' });
    expect(parsePriceText('€18.50')).toEqual({ price: 18.5, currency: '€' });
    expect(parsePriceText('£14')).toEqual({ price: 14, currency: '£' });
    expect(parsePriceText('USD 29.00')).toEqual({ price: 29, currency: '$' });
    expect(parsePriceText('Unknown')).toEqual({});
  });

  it('parses ISO, US slash, European DD/MM, and Month-Name roast dates', () => {
    expect(parseRoastDateIso('2026-12-20')).toBe('2026-12-20');
    expect(parseRoastDateIso('12/20/2026')).toBe('2026-12-20');
    expect(parseRoastDateIso('20/12/2026')).toBe('2026-12-20');
    expect(parseRoastDateIso('Dec 5, 2026')).toBe('2026-12-05');
    expect(parseRoastDateIso('5 December 2026')).toBe('2026-12-05');
    expect(parseRoastDateIso('Unknown')).toBeUndefined();
  });

  it('handles multi-origin blends and normalizes "Columbia" typo to "Colombia"', () => {
    const res = parseCoffeeAiResponse(
      'Stumptown — Hair Bender. Blend of Columbia, Ethiopia, and Indonesia. Medium roast, notes of sweet citrus and dark chocolate.',
    );
    expect(res.bag.blend).toBe(true);
    expect(res.bag.origin).toContain('Colombia');
    expect(res.bag.origin).not.toContain('Columbia');
    expect(res.bag.origin).toContain('Ethiopia');
    expect(res.bag.roastLevel).toBe('medium');
  });

  it('handles wet-hulled, carbonic maceration, honey, anaerobic, and natural processes', () => {
    expect(
      parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Giling Basah (Wet-Hulled)').bag.process,
    ).toBe('wet_hulled');
    expect(
      parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Carbonic Maceration').bag.process,
    ).toBe('carbonic');
    expect(
      parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Black Honey').bag.process,
    ).toBe('honey');
    expect(
      parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Anaerobic Natural').bag.process,
    ).toBe('anaerobic');
    expect(
      parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Dry Natural').bag.process,
    ).toBe('natural');
  });

  it('handles numbered list AI replies with partial fields and surfaces helpful warnings', () => {
    const reply = [
      '1. Roaster: Intelligentsia',
      '2. Coffee Name: Black Cat Classic',
      '3. Single Origin or Blend: Blend',
      '4. Tasting Notes: Raw sugar, dark chocolate, marshmallow',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.bag.roaster).toBe('Intelligentsia');
    expect(res.bag.name).toBe('Black Cat Classic');
    expect(res.bag.blend).toBe(true);
    expect(res.missingRecommendedFields).toContain('roastLevel');
    expect(res.missingRecommendedFields).toContain('process');
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('handles empty or whitespace input gracefully without throwing', () => {
    const res = parseCoffeeAiResponse('   \n  ');
    expect(res.confidence).toBe('low');
    expect(res.parsedFields).toEqual([]);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('respects explicit Unknown on Roast Level even if raw text mentions unrelated words', () => {
    const reply = [
      'Roaster: Filter Co',
      'Coffee Name: Light Breeze',
      'Roast Level: Unknown',
      'Process: Washed',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.bag.roastLevel).toBe('unknown');
    expect(res.bag.unknownFlags?.roastLevel).toBe(true);
  });

  it('parses species variants (Arabica, Robusta, Arabica/Robusta blend)', () => {
    expect(
      parseCoffeeAiResponse('Roaster: Nguyen Coffee\nCoffee Name: Loyalty\nSpecies: Arabica & Robusta Blend').bag.species,
    ).toBe('blend');
    expect(
      parseCoffeeAiResponse('Roaster: Nguyen Coffee\nCoffee Name: Truegrit\nSpecies: 100% Peaberry Robusta').bag.species,
    ).toBe('robusta');
  });

  it('parses special varietals like Pink Bourbon, Pacamara, and Gesha without duplicating Bourbon', () => {
    const res = parseCoffeeAiResponse(
      'Hydrangea — El Paraiso. Pink Bourbon and Gesha from Colombia, natural process, light roast.',
    );
    expect(res.bag.varietal).toBe('Pink Bourbon, Gesha');
  });

  it('handles full real-world roaster roast, process, decaf, and SHB/SHG elevation synonyms', () => {
    // Roast synonyms (both structured and raw)
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Nordic light').bag.roastLevel).toBe('light');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Filter roast').bag.roastLevel).toBe('light');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: City').bag.roastLevel).toBe('medium_light');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: City+').bag.roastLevel).toBe('medium_light');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Omni roast').bag.roastLevel).toBe('medium');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Full City').bag.roastLevel).toBe('medium');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Full City+').bag.roastLevel).toBe('medium_dark');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Vienna').bag.roastLevel).toBe('medium_dark');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: French').bag.roastLevel).toBe('dark');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Italian').bag.roastLevel).toBe('dark');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nRoast Level: Espresso roast').bag.roastLevel).toBe('dark');

    // Process synonyms
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Pulped natural').bag.process).toBe('honey');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Red honey').bag.process).toBe('honey');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: White honey').bag.process).toBe('honey');
    expect(parseCoffeeAiResponse('Roaster: A\nCoffee Name: B\nProcess: Washed / Natural').bag.process).toBe('natural');

    // Decaf shorthand abbreviations (SWP, MWP, Sugarcane EA, Ethyl Acetate)
    const swp = parseCoffeeAiResponse('Roaster — Guatemala SHB Decaf. SWP process, Full City+ roast.');
    expect(swp.bag.decaf).toBe(true);
    expect(swp.bag.decafProcess).toBe('swiss_water');
    expect(swp.bag.roastLevel).toBe('medium_dark');
    expect(swp.bag.elevationClass).toBe('high');

    const mwp = parseCoffeeAiResponse('Roaster — Mexico SHG Decaf. MWP decaffeinated, Omni roast.');
    expect(mwp.bag.decaf).toBe(true);
    expect(mwp.bag.decafProcess).toBe('mountain_water');
    expect(mwp.bag.roastLevel).toBe('medium');
    expect(mwp.bag.elevationClass).toBe('high');

    const ea = parseCoffeeAiResponse('Roaster — Colombia Huila. Sugarcane EA Ethyl Acetate decaf, Nordic light.');
    expect(ea.bag.decaf).toBe(true);
    expect(ea.bag.decafProcess).toBe('ea_sugarcane');
    expect(ea.bag.roastLevel).toBe('light');
  });
});
