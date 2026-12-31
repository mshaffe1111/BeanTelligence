/**
 * Sprint 8 Core Unit Suite — xBloom Studio & Original Smart Brewer Engine (`src/core/xbloom/xbloomModel.ts`):
 *   - Integer mL pour conservation & <=127 mL firmware sub-packet segmentation
 *   - Third-party dripper (`cupType === 'other'`) mechanical shaker agitation lock-off
 *   - Bean-physics 48mm RPM selection (60-120 RPM in 10-RPM steps)
 *   - Bidirectional `synthesizeXBloomCardFromRecipe` <-> `parseXBloomCardToCoffeeAndRecipe`
 *   - Byte-exact NFC binary round-trip (`XBRecipeWriterPlus` Maxim CRC-8 `0x8C`)
 *   - Byte-exact BLE J15 GATT packets verified against real Android HCI snoop hex captures (`brAzzi64/xbloom-ble`)
 *   - Closed-loop `diagnoseXBloomDialIn`
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  applyRecipeDialInDeltas,
  apportionIntegerPourVolumes,
  boilingPointAtAltitudeC,
  BREW_METHODS,
  buildBrewRecipeFromXBloomCard,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  buildXBloomBleBrewSequence,
  buildXBloomBleCommandPacket,
  bytesToHex,
  clampXBloomCardToAltitude,
  computeKettleFillPrediction,
  computeXBloomBleCrc16,
  computeXBloomNfcCrc8,
  decodeXBloomNfcBinary,
  decodeXBloomNfcPayload,
  diagnoseXBloomDialIn,
  encodeXBloomNfcBinary,
  encodeXBloomNfcPayload,
  exportHistoryCsv,
  exportSaveV6Json,
  extractXBloomShareId,
  formatXBloomNdefHex,
  HISTORY_CANONICAL_COLUMNS,
  hexToBytes,
  importSaveData,
  lookupXBloomCardByUidOrXid,
  normalizeMethodId,
  normalizeNfcUid,
  parseXBloomCardToCoffeeAndRecipe,
  parseXBloomCardVaultJson,
  predictOmniOpticalD50Um,
  recommendXBloomGrinderRpm,
  removeXBloomBoundCard,
  serializeCsv,
  serializeXBloomCardVaultJson,
  snapXBloomRpm,
  splitVolumeIntoFirmwareSubPackets,
  STORAGE_KEYS,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
  translateGrinderSettingAcrossCatalog,
  upsertXBloomBoundCard,
  XBLOOM_BLE_COMMANDS,
  XBLOOM_CARD_VAULT_STORAGE_KEY,
  XBLOOM_CUP_DOSE_LIMITS_G,
  XBLOOM_GATT_UUIDS,
  XBLOOM_VALID_RPMS,
  type CoffeeBag,
} from '../../src/core';

const SAMPLE_COFFEE: CoffeeBag = {
  id: 'eth-gesha-1',
  coffeeId: 'eth-gesha-1',
  roaster: 'Sey Coffee',
  name: 'Worka Chelbesa',
  origin: 'Ethiopia',
  region: 'Gedeb',
  varietal: 'Gesha',
  species: 'arabica',
  blend: false,
  roastLevel: 'light',
  process: 'washed',
  decaf: false,
  elevationClass: 'very_high',
  elevationM: 2150,
  roastDate: '2026-12-16',
  bagNotes: ['Jasmine', 'Bergamot', 'White Peach'],
};

describe('xBloom Recipe Synthesis, Safety Locks & Bidirectional Import', () => {
  it('includes xbloom and all 25 canonical brewers in ALL_BREW_METHOD_IDS while synthesizing integer-exact xBloom cards', () => {
    expect(ALL_BREW_METHOD_IDS).toHaveLength(26);
    expect(ALL_BREW_METHOD_IDS).toContain('xbloom');
    expect(XBLOOM_GATT_UUIDS.service).toBe(
      '0000e0ff-3c17-d293-8e48-14fe2e4da212',
    );
    expect(XBLOOM_CUP_DOSE_LIMITS_G.xpod.maxG).toBe(16);
    expect(XBLOOM_VALID_RPMS).toEqual([60, 70, 80, 90, 100, 110, 120]);
    expect(snapXBloomRpm(86)).toBe(90);
    expect(splitVolumeIntoFirmwareSubPackets(280)).toEqual([127, 127, 26]);
    expect(apportionIntegerPourVolumes([33.3, 33.3, 33.4], 251)).toEqual([
      84, 83, 84,
    ]);

    // Decaf gets 60 RPM slow-shear; light washed Gesha gets <=80 RPM clarity
    expect(
      recommendXBloomGrinderRpm({ decaf: true, roastLevel: 'medium' }).rpm,
    ).toBe(60);
    expect(recommendXBloomGrinderRpm(SAMPLE_COFFEE, 'clarity').rpm).toBe(70);

    const v60Recipe = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'xbloom-omni',
      targetDoseG: 15,
      targetWaterG: 251,
      brewDate: '2026-12-30',
    });

    const studioCard = synthesizeXBloomCardFromRecipe(
      v60Recipe,
      SAMPLE_COFFEE,
      {
        model: 'studio',
        cupType: 'omni_dripper_2',
        samoRoomTempBloom: true,
        preferRiverPattern: true,
      },
    );

    expect(studioCard.doseG).toBe(15);
    expect(studioCard.totalWaterMl).toBe(251);
    const pourSum = studioCard.pours.reduce((s, p) => s + p.volumeMl, 0);
    expect(pourSum).toBe(251);
    expect(studioCard.pours.every((p) => Number.isInteger(p.volumeMl))).toBe(
      true,
    );
    expect(studioCard.pours[0]?.tempC).toBe('RT');
    expect(studioCard.pours[0]?.effectiveTempC).toBe(22);
    expect(studioCard.grindSize).toBeGreaterThanOrEqual(35);
    expect(studioCard.grindSize).toBeLessThanOrEqual(60);
  });

  it('strictly locks cradle shaker agitation to none on third-party (other) drippers and scales oversized xPod doses', () => {
    const bigRecipe = synthesizeBrewRecipe({
      coffee: { ...SAMPLE_COFFEE, roastLevel: 'medium' },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetDoseG: 22,
      targetWaterG: 352,
      brewDate: '2026-12-30',
    });

    const otherCard = synthesizeXBloomCardFromRecipe(bigRecipe, SAMPLE_COFFEE, {
      cupType: 'other',
    });
    expect(
      otherCard.pours.every(
        (p) => p.agitation === 'none' && p.hardwareAgitationMask === 0,
      ),
    ).toBe(true);

    const xpodCard = synthesizeXBloomCardFromRecipe(bigRecipe, SAMPLE_COFFEE, {
      cupType: 'xpod',
      model: 'original',
    });
    expect(xpodCard.doseG).toBe(16);
    expect(xpodCard.ratio).toBeCloseTo(16.0, 1);
    expect(xpodCard.grindSize).toBeGreaterThanOrEqual(1);
    expect(xpodCard.grindSize).toBeLessThanOrEqual(30);
    expect(xpodCard.warnings.length).toBeGreaterThan(0);
  });

  it('round-trips xBloom NFC binary payloads (including step < 40, pre-ground off=41, and CRC-8) & Cloud recipeVo JSON', () => {
    const baseRec = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      targetDoseG: 15,
      targetWaterG: 240,
      brewDate: '2026-12-30',
    });
    const card = synthesizeXBloomCardFromRecipe(baseRec, SAMPLE_COFFEE, {
      xid: 'BT801',
    });
    // Force a fine step (< 40) to test signed offset-40 byte encoding!
    const fineCard = { ...card, grindSize: 28, rpm: 80 as const };

    const nfcUnsigned = encodeXBloomNfcPayload(fineCard, {
      withSignature: false,
    });
    expect(computeXBloomNfcCrc8(nfcUnsigned)).toBeTypeOf('number');
    const decoded = decodeXBloomNfcPayload(nfcUnsigned);
    expect(decoded.checksumValid).toBe(true);
    expect(decoded.xid).toBe('BT801');
    expect(decoded.doseG).toBe(15);
    expect(decoded.totalWaterMl).toBe(240);
    expect(decoded.grindSize).toBe(28);
    expect(decoded.rpm).toBe(80);
    expect(decoded.pours.length).toBe(fineCard.pours.length);

    // Pre-ground card round-trips with useBuiltInGrinder === false
    const preGroundNfc = encodeXBloomNfcPayload({
      ...fineCard,
      useBuiltInGrinder: false,
      grindSize: null,
    });
    const preGroundHex = bytesToHex(preGroundNfc);
    const parsedFromHex = parseXBloomCardToCoffeeAndRecipe(preGroundHex);
    expect(parsedFromHex.card.useBuiltInGrinder).toBe(false);
    expect(parsedFromHex.card.grindSize).toBeNull();
    expect(hexToBytes(preGroundHex)).toEqual(preGroundNfc);

    // Cloud recipeVo payload import
    const cloudImport = parseXBloomCardToCoffeeAndRecipe({
      recipeVo: {
        theName: 'DAK | Milky Cake',
        grandWater: 16,
        grinderSize: 48,
        isSetGrinderSize: 1,
        dose: 15,
        pourCount: 3,
        rpm: 90,
        cupType: 2,
        podsVo: { id: 'DAK01', subtitle: 'Cardamom, Pistachio, Vanilla' },
        pourList: [
          { volume: 45, temperature: 93, flowRate: 3.0, pattern: 2, pausing: 30, isEnableVibrationAfter: 1 },
          { volume: 100, temperature: 92, flowRate: 3.3, pattern: 3, pausing: 15, isEnableVibrationAfter: 0 },
          { volume: 95, temperature: 90, flowRate: 3.2, pattern: 1, pausing: 20, isEnableVibrationAfter: 0 },
        ],
      },
    });
    expect(cloudImport.coffee.roaster).toBe('DAK');
    expect(cloudImport.coffee.name).toBe('Milky Cake');
    expect(cloudImport.card.totalWaterMl).toBe(240);
    expect(cloudImport.recipe.hotWaterG).toBe(240);
  });

  it('matches all 7 real Android HCI snoop BLE J15 packets from brAzzi64/xbloom-ble byte-for-byte and diagnoses dial-in symptoms', () => {
    // Ground-truth hex captures from physical xBloom Studio V12.0D.500 HCI snoop log:
    const proPkt = buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.MODE_SWITCH,
      funcCode: 2,
      rawPayload: [0x00, 0x00, 0x00, 0x00],
    });
    expect(proPkt.hexUpper).toBe('580102F72C1000000001000000002A90');

    const easyPkt = buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.MODE_SWITCH,
      funcCode: 2,
      rawPayload: [0x91, 0x32, 0x78, 0x56],
    });
    expect(easyPkt.hexUpper).toBe('580102F72C100000000191327856FF58');

    const stopPkt = buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.BREWER_STOP,
      funcCode: 1,
    });
    expect(stopPkt.hexUpper).toBe('5801019B110C000000013643');
    expect(computeXBloomBleCrc16(stopPkt.bytes.slice(0, -2))).toBe(0x4336);

    const quitPkt = buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.BREWER_QUIT,
      funcCode: 1,
    });
    expect(quitPkt.hexUpper).toBe('5801014D1F0C000000018BD6');

    const homePkt = buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.BACK_TO_HOME,
      funcCode: 1,
    });
    expect(homePkt.hexUpper).toBe('580101561F0C00000001C015');

    const baseRec = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      targetDoseG: 16,
      targetWaterG: 256,
      brewDate: '2026-12-30',
    });
    const card16 = synthesizeXBloomCardFromRecipe(baseRec, SAMPLE_COFFEE);
    const seq = buildXBloomBleBrewSequence(card16, {
      cupMaxWeightG: 200.0,
      cupMinWeightG: 80.0,
    });

    expect(seq.handshake.hexUpper).toBe(
      '580101A41F1400000001B900000001000000BDD1',
    );
    expect(seq.bypassAndDose.hexUpper).toBe(
      '580101A61F1800000001000000000000000010000000088C',
    );
    expect(seq.setCupRange.hexUpper).toBe(
      '580101A81F1400000001000048430000A0422A0F',
    );
    expect(seq.executeRecipe.hexUpper).toBe('580101421F0C000000017FCF');

    // Dial-in diagnosis preserves exact integer mL sum and moves grind/RPM in physical direction
    const sourFix = diagnoseXBloomDialIn('sour', card16);
    expect(sourFix.grindStepDelta).toBeLessThan(0);
    expect(sourFix.tempDeltaC).toBeGreaterThan(0);
    expect(
      sourFix.nextCard.pours.reduce((s, p) => s + p.volumeMl, 0),
    ).toBe(sourFix.nextCard.totalWaterMl);

    const chokedFix = diagnoseXBloomDialIn('choked', card16);
    expect(chokedFix.grindStepDelta).toBeGreaterThan(0);
    expect(chokedFix.rpmDelta).toBeLessThanOrEqual(0);
  });

  it('S9-WP2: normalizes NFC UIDs, manages XBloomCardVault CRUD losslessly in v6 JSON preservedKeys, and leaves untouched legacy saves byte-identical', () => {
    expect(XBLOOM_CARD_VAULT_STORAGE_KEY).toBe('beantelligence-xbloom-cards-v1');
    expect(normalizeNfcUid('e0-04-01-00-55-aa-12-34')).toBe(
      'E0:04:01:00:55:AA:12:34',
    );
    expect(normalizeNfcUid('0xe004010055aa1234')).toBe(
      'E0:04:01:00:55:AA:12:34',
    );
    expect(normalizeNfcUid('  ')).toBe('');

    // Corruption-proof parser never throws
    expect(parseXBloomCardVaultJson(null)).toEqual({});
    expect(parseXBloomCardVaultJson('{corrupted json')).toEqual({});

    expect(BUILTIN_XBLOOM_REFERENCE_CARDS).toHaveLength(4);
    for (const preset of BUILTIN_XBLOOM_REFERENCE_CARDS) {
      const sumMl = preset.card.pours.reduce((s, p) => s + p.volumeMl, 0);
      expect(sumMl).toBe(preset.card.totalWaterMl);
      expect(preset.description).not.toContain('—');
    }

    const ref0 = BUILTIN_XBLOOM_REFERENCE_CARDS[0]!;
    let vault = upsertXBloomBoundCard(
      {},
      {
        uid: 'e0 04 01 00 55 aa 12 34',
        card: ref0.card,
        bag: ref0.bag,
        shareUrl: 'https://share-h5.xbloom.com/?xid=BTOMNI1',
        nowIso: '2026-12-30T10:00:00.000Z',
      },
    );
    vault = upsertXBloomBoundCard(vault, {
      uid: 'E0:04:01:00:55:AA:12:34',
      card: ref0.card,
      nowIso: '2026-12-30T11:00:00.000Z',
      incrementScan: true,
    });

    const foundByUid = lookupXBloomCardByUidOrXid(vault, {
      uid: '0xE004010055AA1234',
    });
    expect(foundByUid).not.toBeNull();
    expect(foundByUid!.scanCount).toBe(2);
    expect(foundByUid!.boundAt).toBe('2026-12-30T10:00:00.000Z');
    expect(foundByUid!.lastScannedAt).toBe('2026-12-30T11:00:00.000Z');

    const foundByXid = lookupXBloomCardByUidOrXid(vault, { xid: 'btomni1' });
    expect(foundByXid?.uid).toBe('E0:04:01:00:55:AA:12:34');

    const serialized = serializeXBloomCardVaultJson(vault);
    const reParsedVault = parseXBloomCardVaultJson(serialized);
    expect(reParsedVault).toEqual(vault);

    const afterRemove = removeXBloomBoundCard(vault, 'e0-04-01-00-55-aa-12-34');
    expect(Object.keys(afterRemove)).toHaveLength(0);

    // Verify lossless preservedKeys round-trip through exportSaveV6Json -> importSaveData
    const minimalSnap = importSaveData(
      JSON.stringify({
        schema: 'beantelligence-save-v6',
        version: 6,
        exportedAt: '2026-12-30T12:00:00.000Z',
        keys: {
          [XBLOOM_CARD_VAULT_STORAGE_KEY]: serialized,
        },
        extraKeys: {},
      }),
    );
    const exportedV6 = exportSaveV6Json(minimalSnap);
    const reimportedSnap = importSaveData(exportedV6);
    expect(
      parseXBloomCardVaultJson(
        reimportedSnap.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY],
      ),
    ).toEqual(vault);

    // Verify untouched legacy 25-coffee user save stays 100% byte-identical with zero unsolicited vault keys injected
    const fixturePath = path.resolve(
      process.cwd(),
      '.local-fixtures/user-save-v6.json',
    );
    if (
      process.env['CI_SKIP_LOCAL_FIXTURES'] !== '1' &&
      fs.existsSync(fixturePath)
    ) {
      const legacySnap = importSaveData(fs.readFileSync(fixturePath, 'utf8'));
      expect(
        Object.prototype.hasOwnProperty.call(
          legacySnap.preservedKeys,
          XBLOOM_CARD_VAULT_STORAGE_KEY,
        ),
      ).toBe(false);
      const pass1 = exportSaveV6Json(legacySnap);
      const pass2 = exportSaveV6Json(importSaveData(pass1));
      expect(pass2).toBe(pass1);
      expect(pass1).not.toContain(XBLOOM_CARD_VAULT_STORAGE_KEY);
    }
  });

  it('S9-WP2: parses share-h5.xbloom.com URLs (RSA IDs, Base64 JSON, surrounding chat text), nested data.recipeVo aliases, ISO-15693 block dumps, and app text summaries', () => {
    const shareExtracted = extractXBloomShareId(
      'Check out my xBloom recipe: https://share-h5.xbloom.com/?id=RSA_98765xyz&xid=eth01!',
    );
    expect(shareExtracted).toEqual({
      shareId: 'RSA_98765xyz',
      xid: 'ETH01',
      url: 'https://share-h5.xbloom.com/?id=RSA_98765xyz&xid=eth01',
    });

    // Offline bare share URL resolves cleanly without crashing
    const offlineShare = parseXBloomCardToCoffeeAndRecipe(
      'Check out my xBloom recipe: https://share-h5.xbloom.com/?id=RSA_98765xyz',
    );
    expect(offlineShare.card.totalWaterMl).toBeGreaterThan(150);
    expect(
      offlineShare.card.notes.some((n) => n.includes('share-h5.xbloom.com')),
    ).toBe(true);

    // Base64-encoded JSON inside share-h5.xbloom.com/?id=...
    const embeddedJson = JSON.stringify({
      recipeVo: {
        theName: 'Luna | Strawberry Sundae',
        dose: 15,
        cupType: 1,
        grindSize: 42,
        rpm: 80,
        pourList: [
          { volume: 45, waterTemp: 'RT', flowRate: 3.0, patter: 2, pause: 32, agitationAfter: true },
          { volume: 195, waterTemp: 92, flowRate: 3.2, patter: 3, pause: 15, agitationBefore: false },
        ],
      },
    });
    const b64 = Buffer.from(embeddedJson, 'utf8').toString('base64');
    const b64UrlImport = parseXBloomCardToCoffeeAndRecipe(
      `https://share-h5.xbloom.com/?id=${encodeURIComponent(b64)}`,
    );
    expect(b64UrlImport.coffee.roaster).toBe('Luna');
    expect(b64UrlImport.coffee.name).toBe('Strawberry Sundae');
    expect(b64UrlImport.card.cupType).toBe('xpod');
    expect(b64UrlImport.card.pours[0]?.tempC).toBe('RT');
    expect(b64UrlImport.card.pours[1]?.pattern).toBe('circular');

    // Nested data.recipeVo with cupType 3 ('other') locks agitation off even if agitationAfter is true
    const nestedOther = parseXBloomCardToCoffeeAndRecipe({
      data: {
        recipeVo: {
          roaster: 'Sey',
          theName: 'Bukeye Burundi',
          dose: 16,
          cupType: 3,
          grindSize: 50,
          rpm: 80,
          pourList: [
            { volume: 48, waterTemp: 94, flowRate: 3.1, patter: 'spiral', pause: 30, agitationAfter: 1 },
            { volume: 208, waterTemp: 93, flowRate: 3.3, patter: 'center', pause: 20, agitationBefore: 1 },
          ],
        },
      },
    });
    expect(nestedOther.card.cupType).toBe('other');
    expect(nestedOther.card.pours.every((p) => p.agitation === 'none')).toBe(
      true,
    );
    expect(nestedOther.recipe.methodId).toBe('v60');

    // Multi-line space/colon-separated ISO-15693 block dump
    const rawNfc = encodeXBloomNfcPayload(
      BUILTIN_XBLOOM_REFERENCE_CARDS[2]!.card,
    );
    const hexPairs = Array.from(rawNfc, (b) =>
      b.toString(16).padStart(2, '0').toUpperCase(),
    );
    const blockDump = [
      `Block 00: ${hexPairs.slice(0, 8).join(':')}`,
      `Block 01: ${hexPairs.slice(8, 16).join(' ')}`,
      `Block 02: ${hexPairs.slice(16).join(' ')}`,
    ].join('\n');
    const fromDump = parseXBloomCardToCoffeeAndRecipe(blockDump);
    expect(fromDump.card.xid).toBe('BTNAT01');
    expect(fromDump.card.totalWaterMl).toBe(248);

    // Human app text summary paste
    const fromSummary = parseXBloomCardToCoffeeAndRecipe(
      [
        'Onyx | Geometry Washed',
        'Dose: 15g | Ratio: 1:16 | Omni Dripper | Grind: 47 | 90 RPM',
        'Bloom: 45ml @ 93C Spiral 3.0ml/s Pause 30s Shake After',
        'Pour 2: 100ml @ 92C Circular 3.3ml/s Pause 15s',
        'Pour 3: 95ml @ 91C Center 3.1ml/s Pause 20s',
      ].join('\n'),
    );
    expect(fromSummary.coffee.roaster).toBe('Onyx');
    expect(fromSummary.card.grindSize).toBe(47);
    expect(fromSummary.card.rpm).toBe(90);
    expect(fromSummary.card.totalWaterMl).toBe(240);
  });

  it('S10-WP2: buildBrewRecipeFromXBloomCard bridges RT Samo blooms, thermal step-downs, Flash-Iced carafe ice, and Omni Step + RPM into NaN-free BrewRecipes', () => {
    expect(ALL_BREW_METHOD_IDS).toHaveLength(26);

    // 1. Standard Studio card: Omni Step 48 · 90 RPM + Center/Circular/Spiral + shaker agitation + exact step durations
    const dakImport = parseXBloomCardToCoffeeAndRecipe({
      recipeVo: {
        theName: 'DAK | Milky Cake',
        grinderSize: 48,
        isSetGrinderSize: 1,
        dose: 15,
        pourCount: 3,
        rpm: 90,
        cupType: 2,
        podsVo: { id: 'DAK01', subtitle: 'Cardamom, Pistachio, Vanilla' },
        pourList: [
          { volume: 45, temperature: 93, flowRate: 3.0, pattern: 2, pausing: 30, isEnableVibrationAfter: 1 },
          { volume: 100, temperature: 92, flowRate: 3.3, pattern: 3, pausing: 15, isEnableVibrationAfter: 0 },
          { volume: 95, temperature: 90, flowRate: 3.2, pattern: 1, pausing: 20, isEnableVibrationAfter: 0 },
        ],
      },
    });
    const dakRecipe = buildBrewRecipeFromXBloomCard(
      dakImport.card,
      dakImport.coffee,
      'C',
    );
    expect(dakRecipe.grinderSettingLabel).toBe('Omni Step 48 · 90 RPM');
    expect(dakRecipe.grindUm).toBeGreaterThan(500);
    expect(dakRecipe.grindUm).toBeLessThan(800);
    expect(dakRecipe.steps).toHaveLength(3);
    // 0-based PourStep.index contract (0..N-1) so UI renders "Step 1/3 · Bloom" at 00:00, never "Step 2/3"!
    expect(dakRecipe.steps.map((s) => s.index)).toEqual([0, 1, 2]);
    expect(dakRecipe.steps[0]?.instruction).toContain('90 RPM');
    expect(dakRecipe.steps[0]?.instruction).toContain('Spiral');
    expect(dakRecipe.steps[0]?.instruction).toContain('shaker agitation after pour');
    expect(dakRecipe.steps[0]?.agitationCue).toContain('agitation');
    expect(dakRecipe.steps[1]?.instruction).toContain('Circular');
    expect(dakRecipe.steps[2]?.instruction).toContain('Center');

    // Exact timing invariant: endTimeS - startTimeS === round(volumeMl / flowRateMlPerS) + pauseS
    dakImport.card.pours.forEach((p, idx) => {
      const step = dakRecipe.steps[idx]!;
      const expectedDur = Math.round(p.volumeMl / p.flowRateMlPerS) + p.pauseS;
      expect(step.endTimeS - step.startTimeS).toBe(expectedDur);
    });
    expect(dakRecipe.steps[dakRecipe.steps.length - 1]?.cumulativeWaterG).toBe(240);
    expect(dakRecipe.totalTimeS).toBe(
      dakRecipe.steps[dakRecipe.steps.length - 1]?.endTimeS,
    );

    // 2. All 4 built-in reference cards (including Samo 'RT' bloom & Flash-Iced 105g carafeIceG) in both °C and °F
    for (const preset of BUILTIN_XBLOOM_REFERENCE_CARDS) {
      for (const unit of ['C', 'F'] as const) {
        const rec = buildBrewRecipeFromXBloomCard(preset.card, preset.bag, unit);
        expect(JSON.stringify(rec)).not.toMatch(/\b(?:NaN|Infinity)\b/);
        expect(JSON.stringify(rec)).not.toContain('—');
        expect(rec.predictedEyPct).toBeGreaterThanOrEqual(13.5);
        expect(rec.predictedEyPct).toBeLessThanOrEqual(25.5);
        expect(rec.predictedTdsPct).toBeGreaterThan(0.8);
        expect(rec.predictedTdsPct).toBeLessThan(3.0);

        const sumStepsWater = rec.steps.reduce((s, st) => s + st.pourWaterG, 0);
        expect(sumStepsWater).toBe(rec.waterG);
        expect(rec.steps[rec.steps.length - 1]?.cumulativeWaterG).toBe(rec.waterG);
        expect(rec.steps.map((st) => st.index)).toEqual(
          rec.steps.map((_, idx) => idx),
        );

        if (preset.id === 'light-floral-xpod') {
          expect(rec.steps[0]?.instruction).toContain('Room-Temp');
          if (unit === 'F') {
            expect(rec.steps[0]?.instruction).toContain('72°F');
          }
          // Primary hot extraction temp comes from the 93..91°C extraction pours, not 22°C RT bloom!
          expect(rec.tempC).toBeGreaterThanOrEqual(91);
        }
        if (preset.id === 'flash-iced-japanese-omni') {
          expect(rec.techniqueId).toBe('flash');
          expect(rec.iceG).toBe(105);
          expect(rec.hotWaterG).toBe(175);
          expect(rec.waterG).toBe(280);
          expect(rec.steps[0]?.isIceStep).toBe(true);
          expect(rec.steps[0]?.pourWaterG).toBe(105);
        }
      }
    }

    // 3. Finer xBloom step monotonically predicts higher EY% than coarser step on identical pours
    const fineCard = { ...dakImport.card, grindSize: 36, predictedMicrons: null };
    const coarseCard = { ...dakImport.card, grindSize: 58, predictedMicrons: null };
    const fineRec = buildBrewRecipeFromXBloomCard(fineCard, dakImport.coffee);
    const coarseRec = buildBrewRecipeFromXBloomCard(coarseCard, dakImport.coffee);
    expect(fineRec.grindUm).toBeLessThan(coarseRec.grindUm);
    expect(fineRec.predictedEyPct).toBeGreaterThan(coarseRec.predictedEyPct);
  });

  it('S11-CORE: xBloom 15th brewer physics, dual-order synthesizeXBloomCardFromRecipe, altitude boil cap, formatXBloomNdefHex <-> decodeXBloomNfcBinary, and lossless BLE/NFC/CSV v6 round-trip', () => {
    // 1. 15th brewer catalog & schema aliases
    const xbSpec = BREW_METHODS.xbloom;
    expect(xbSpec.name).toBe('xBloom Studio');
    expect(xbSpec.usesGooseneckKettle).toBe(false);
    expect(xbSpec.minDoseG).toBe(8);
    expect(xbSpec.maxDoseG).toBe(25);
    expect(xbSpec.minWaterG).toBe(120);
    expect(xbSpec.maxWaterG).toBe(380);
    expect(xbSpec.supportsTechniques).toEqual([
      'standard',
      'pulse',
      'hoffmann',
      'april_50_50',
      'osmotic_flow',
      'flash',
      'iceafter',
    ]);
    expect(normalizeMethodId('xBloom Studio')).toBe('xbloom');
    expect(normalizeMethodId('Omni Dripper 2')).toBe('xbloom');
    expect(normalizeMethodId('xPod')).toBe('xbloom');

    // Direct kettle-fill contract on xBloom: applicable === false + rear reservoir guidance
    const directKf = computeKettleFillPrediction({
      methodId: 'xbloom',
      hotWaterG: 240,
      tempF: 200,
      altitudeBoilCapF: 212,
      totalTimeS: 175,
      filterMedium: 'paper_flat',
    });
    expect(directKf).not.toBeNull();
    expect(directKf!.applicable).toBe(false);
    expect(directKf!.evapLossG).toBe(0);
    expect(directKf!.recommendedFillG).toBeGreaterThanOrEqual(240);
    expect(directKf!.summary).toContain('xBloom Studio heats water inline');

    // Recipe synthesis & 95°C (203°F) proportional inline heater ceiling even after +8°F dial-in bump
    const xbRecipe = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'xbloom',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      targetDoseG: 15,
      targetWaterG: 245,
      brewDate: '2026-12-30',
    });
    expect(xbRecipe.methodId).toBe('xbloom');
    expect(xbRecipe.tempC).toBeLessThanOrEqual(95);
    expect(xbRecipe.tempF).toBeLessThanOrEqual(203);
    expect(xbRecipe.kettleFill?.applicable).toBe(false);
    const bumpedXb = applyRecipeDialInDeltas(xbRecipe, {
      grindDeltaUm: -25,
      tempDeltaF: 8,
      timeDeltaS: 0,
    });
    expect(bumpedXb.tempF).toBeLessThanOrEqual(203);
    expect(bumpedXb.tempC).toBeLessThanOrEqual(95);

    // 2. Dual-signature overload parity: (recipe, coffee, options) === (coffee, recipe, options)
    const cardRecipeFirst = synthesizeXBloomCardFromRecipe(
      xbRecipe,
      SAMPLE_COFFEE,
      {
        model: 'studio',
        cupType: 'omni_dripper_2',
        xid: 'XB01',
      },
    );
    const cardBagFirst = synthesizeXBloomCardFromRecipe(
      SAMPLE_COFFEE,
      xbRecipe,
      {
        model: 'studio',
        cupType: 'omni_dripper_2',
        xid: 'XB01',
      },
    );
    expect(cardBagFirst).toEqual(cardRecipeFirst);
    expect(cardRecipeFirst.grindSize).toBeGreaterThanOrEqual(1);
    expect(cardRecipeFirst.grindSize).toBeLessThanOrEqual(80);
    expect(cardRecipeFirst.rpm).toBeGreaterThanOrEqual(60);
    expect(cardRecipeFirst.rpm).toBeLessThanOrEqual(120);
    expect(
      cardRecipeFirst.pours.every(
        (p) => p.flowRateMlPerS >= 3.0 && p.flowRateMlPerS <= 3.5,
      ),
    ).toBe(true);
    expect(
      cardRecipeFirst.pours.reduce((sum, p) => sum + p.volumeMl, 0),
    ).toBe(cardRecipeFirst.totalWaterMl);

    // xBloom Original model hardware limits: Step 1-30, fixed 80 RPM, fixed 3.5 mL/s
    const origCard = synthesizeXBloomCardFromRecipe(
      SAMPLE_COFFEE,
      xbRecipe,
      {
        model: 'original',
        cupType: 'xpod',
        xid: 'XBOR1',
      },
    );
    expect(origCard.model).toBe('original');
    expect(origCard.grindSize).toBeGreaterThanOrEqual(1);
    expect(origCard.grindSize).toBeLessThanOrEqual(30);
    expect(origCard.rpm).toBe(80);
    expect(origCard.pours.every((p) => p.flowRateMlPerS === 3.5)).toBe(true);
    expect(origCard.pours.reduce((sum, p) => sum + p.volumeMl, 0)).toBe(
      origCard.totalWaterMl,
    );

    // 3. Clausius-Clapeyron altitude boiling-point cap on pour stages:
    //    0 ft -> <= 95°C; 5,280 ft Denver (~94.6°C boil) -> <= 94°C; 8,660 ft Bogotá (~91.2°C boil) -> <= 90°C
    const hotV60 = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'xbloom-omni',
      altitudeFt: 0,
      brewDate: '2026-12-30',
    });
    const seaCard = synthesizeXBloomCardFromRecipe(hotV60, SAMPLE_COFFEE, {
      altitudeFt: 0,
    });
    for (const p of seaCard.pours) {
      if (typeof p.tempC === 'number') {
        expect(p.tempC).toBeLessThanOrEqual(95);
      }
    }

    const denverCard = synthesizeXBloomCardFromRecipe(hotV60, SAMPLE_COFFEE, {
      altitudeFt: 5280,
    });
    for (const p of denverCard.pours) {
      if (typeof p.tempC === 'number') {
        expect(p.tempC).toBeLessThanOrEqual(94);
      }
    }

    const bogotaCard = synthesizeXBloomCardFromRecipe(hotV60, SAMPLE_COFFEE, {
      altitudeFt: 8660,
    });
    for (const p of bogotaCard.pours) {
      if (typeof p.tempC === 'number') {
        expect(p.tempC).toBeLessThanOrEqual(90);
      }
    }

    // Also caps automatically when the input recipe itself was synthesized at 5,280 ft without options.altitudeFt
    const denverRecipe = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'xbloom',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      altitudeFt: 5280,
      brewDate: '2026-12-30',
    });
    const denverAutoCard = synthesizeXBloomCardFromRecipe(
      denverRecipe,
      SAMPLE_COFFEE,
    );
    for (const p of denverAutoCard.pours) {
      if (typeof p.tempC === 'number') {
        expect(p.tempC).toBeLessThanOrEqual(94);
      }
    }

    // 4. formatXBloomNdefHex + encodeXBloomNfcBinary <-> decodeXBloomNfcBinary byte-exact round-trip
    const ndefHex = formatXBloomNdefHex(cardRecipeFirst);
    expect(ndefHex.startsWith('58 42 30 31 ')).toBe(true); // ASCII "XB01"
    expect(ndefHex).toMatch(/^[0-9A-F]{2}(?: [0-9A-F]{2})+$/);

    const nfcBytes = encodeXBloomNfcBinary(cardRecipeFirst);
    const decodedFromHex = decodeXBloomNfcBinary(ndefHex);
    const decodedFromBytes = decodeXBloomNfcBinary(nfcBytes);
    expect(decodedFromHex.checksumValid).toBe(true);
    expect(decodedFromHex).toEqual(decodedFromBytes);
    expect(decodedFromHex.xid).toBe('XB01');
    expect(decodedFromHex.doseG).toBe(cardRecipeFirst.doseG);
    expect(decodedFromHex.totalWaterMl).toBe(cardRecipeFirst.totalWaterMl);
    expect(decodedFromHex.grindSize).toBe(cardRecipeFirst.grindSize);
    expect(decodedFromHex.rpm).toBe(cardRecipeFirst.rpm);

    // Default methodId from buildBrewRecipeFromXBloomCard is now 'xbloom' for omni_dripper_2/xpod and 'v60' for other
    expect(
      buildBrewRecipeFromXBloomCard(cardRecipeFirst, SAMPLE_COFFEE).methodId,
    ).toBe('xbloom');
    const thirdPartyCard = synthesizeXBloomCardFromRecipe(
      xbRecipe,
      SAMPLE_COFFEE,
      { cupType: 'other' },
    );
    expect(thirdPartyCard.pours.every((p) => p.agitation === 'none')).toBe(
      true,
    );
    expect(
      buildBrewRecipeFromXBloomCard(thirdPartyCard, SAMPLE_COFFEE).methodId,
    ).toBe('v60');

    // 5. 100% lossless v6 JSON & 129-col History CSV round-trip preserving prefs.gear.ble (DiFluid R2 + Omni), ownedBrewers ['xbloom'], and xBloom card vault
    const xbHistoryCsv = serializeCsv(HISTORY_CANONICAL_COLUMNS, [
      {
        schema_version: '6.0',
        id: 'xb-brew-1',
        coffee_id: 'eth-gesha-1',
        saved_at: '2026-12-30T14:00:00.000Z',
        cupping_date: '2026-12-30',
        mode: 'single_cup',
        roaster: 'Sey Coffee',
        coffee_name: 'Worka Chelbesa',
        origin: 'Ethiopia',
        process: 'Washed',
        roast_level: 'Light',
        brew_method: 'xBloom Studio',
        brew_dose_g: '15',
        brew_water_g: '245',
        brew_tds_pct: '1.38',
        brew_ey_pct: '19.78',
        score_kind: 'quick',
        my_rating_stars: '4.5',
      },
    ]);
    const vaultJson = serializeXBloomCardVaultJson(
      upsertXBloomBoundCard(
        {},
        {
          uid: 'E0:04:01:00:88:99:AA:BB',
          card: cardRecipeFirst,
          bag: SAMPLE_COFFEE,
          nowIso: '2026-12-30T14:05:00.000Z',
        },
      ),
    );
    const v6Input = JSON.stringify({
      schema: 'beantelligence-save-v6',
      version: 6,
      exportedAt: '2026-12-30T14:10:00.000Z',
      keys: {
        [STORAGE_KEYS.history]: xbHistoryCsv,
        [STORAGE_KEYS.prefsMirror]: JSON.stringify({
          level: 'expert',
          tempUnit: 'C',
          gear: {
            grinderKey: 'xbloom-omni',
            altitudeFt: 5280,
            ownedBrewers: ['v60', 'xbloom'],
            ble: {
              omniDial: '46',
              omniD50Um: 615,
              r2History: [
                {
                  ts: '2026-12-30T14:02:00.000Z',
                  tdsPct: 1.38,
                  tempC: 24.1,
                },
              ],
              xbloomLastDevice: 'xBloom Studio 4F2A',
            },
          },
        }),
        [XBLOOM_CARD_VAULT_STORAGE_KEY]: vaultJson,
      },
      extraKeys: {},
    });

    const snap1 = importSaveData(v6Input);
    expect(snap1.tastings).toHaveLength(1);
    expect(snap1.tastings[0]!.brew.methodId).toBe('xbloom');
    expect(snap1.tastings[0]!.brew.methodRaw).toBe('xBloom Studio');

    // CSV round-trip preserves xBloom Studio method
    const csvRoundTrip = importSaveData(exportHistoryCsv(snap1));
    expect(csvRoundTrip.tastings[0]!.brew.methodId).toBe('xbloom');
    expect(csvRoundTrip.tastings[0]!.brew.methodRaw).toBe('xBloom Studio');

    // Full v6 JSON round-trip preserves prefs.gear.ble, omniCalibration, ownedBrewers, and xBloom card vault
    const snap2 = importSaveData(exportSaveV6Json(snap1));
    expect(snap2.prefs.gear.ownedBrewers).toEqual(['v60', 'xbloom']);
    expect(snap2.prefs.gear.omniCalibration).toEqual({
      grinderId: 'xbloom-omni',
      dial: '46',
      dialNumber: 46,
      d50Um: 615,
    });
    expect(snap2.prefs.gear.ble).toEqual({
      omniDial: '46',
      omniD50Um: 615,
      r2History: [
        {
          ts: '2026-12-30T14:02:00.000Z',
          tdsPct: 1.38,
          tempC: 24.1,
        },
      ],
      xbloomLastDevice: 'xBloom Studio 4F2A',
    });
    expect(
      parseXBloomCardVaultJson(
        snap2.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY],
      )['E0:04:01:00:88:99:AA:BB']?.card.xid,
    ).toBe('XB01');
  });

  it('BT-140 & BT-141: prevents cross-grinder DiFluid Omni 1600 µm boulder poisoning (V60 -> xBloom -> V60) and clamps 95°C presets via clampXBloomCardToAltitude', () => {
    // 1. BT-140: Legacy v6 save with Timemore S3 grinderKey + unscoped ble { omniDial: "6.5", omniD50Um: 565 }
    const legacyV6Payload = JSON.stringify({
      schema: 'beantelligence-save-v6',
      version: 6,
      exportedAt: '2026-12-30T15:00:00.000Z',
      keys: {
        [STORAGE_KEYS.prefsMirror]: JSON.stringify({
          level: 'enthusiast',
          tempUnit: 'F',
          gear: {
            grinderKey: 'timemore-s3',
            grinderName: 'Timemore Chestnut S3',
            grinderType: 'burr',
            ownedBrewers: ['v60', 'xbloom'],
            ble: {
              omniDial: '6.5',
              omniD50Um: 565,
              omniSpan: 1.18,
            },
          },
        }),
      },
      extraKeys: {},
    });

    const snap = importSaveData(legacyV6Payload);
    const omni = snap.prefs.gear.omniCalibration;
    expect(omni).toBeDefined();
    expect(omni!.grinderId).toBe('timemore-s3');
    expect(omni!.d50Um).toBe(565);

    // Untouched legacy export does NOT inject unsolicited omniGrinderKey into ble
    const untouchedExport = importSaveData(exportSaveV6Json(snap));
    expect(untouchedExport.prefs.gear.ble).toEqual({
      omniDial: '6.5',
      omniD50Um: 565,
      omniSpan: 1.18,
    });

    // Timemore S3 continues honoring Dial 6.5 -> 565 µm D50 (BT-101 intact!)
    expect(predictOmniOpticalD50Um('timemore-s3', 65, omni)).toBe(565);
    const v60OnS3 = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      omniCalibration: omni,
      brewDate: '2026-12-30',
    });
    expect(v60OnS3.predictedOpticalD50Um).toBeDefined();
    expect(v60OnS3.predictedOpticalD50Um!).toBeGreaterThanOrEqual(420);
    expect(v60OnS3.predictedOpticalD50Um!).toBeLessThanOrEqual(680);

    // Switching active grinder to 'xbloom-omni' (both xBloom & V60) NEVER produces 1600 µm boulders!
    const xbOnOmni = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'xbloom',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      omniCalibration: omni,
      brewDate: '2026-12-30',
    });
    expect(xbOnOmni.predictedOpticalD50Um).toBeUndefined();
    expect(xbOnOmni.grindUm).toBeGreaterThanOrEqual(500);
    expect(xbOnOmni.grindUm).toBeLessThanOrEqual(850);

    const v60OnOmni = synthesizeBrewRecipe({
      coffee: SAMPLE_COFFEE,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      omniCalibration: omni,
      brewDate: '2026-12-30',
    });
    expect(v60OnOmni.predictedOpticalD50Um).toBeUndefined();
    expect(v60OnOmni.grindUm).toBeGreaterThanOrEqual(500);
    expect(v60OnOmni.grindUm).toBeLessThanOrEqual(850);

    // Even an unscoped in-memory { dial: '6.5', d50Um: 565 } (without grinderId) is blocked by the >2.2x cross-scale guard on xbloom-omni!
    expect(
      predictOmniOpticalD50Um('xbloom-omni', 42, {
        dial: '6.5',
        d50Um: 565,
      }),
    ).toBeUndefined();

    // Cross-grinder translator with sourceGrinderId='xbloom-omni' and Timemore S3 omniCalibration ALSO ignores S3 Omni on xbloom-omni
    const translatedXb = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'xbloom-omni',
      sourceSettingNumber: 46,
      omniCalibration: omni,
    });
    expect(translatedXb.predictedOmniOpticalD50Um).toBeUndefined();
    expect(translatedXb.resolvedMicrons).toBeGreaterThanOrEqual(500);
    expect(translatedXb.resolvedMicrons).toBeLessThanOrEqual(800);

    // When active grinderKey is switched to 'xbloom-omni' and saved, omniGrinderKey='timemore-s3' IS persisted losslessly so reload never re-poisons!
    snap.prefs.gear.grinderKey = 'xbloom-omni';
    snap.prefs.gear.grinderName = 'xBloom Studio 48mm Omni Grinder';
    const switchedSnap = importSaveData(exportSaveV6Json(snap));
    expect(switchedSnap.prefs.gear.grinderKey).toBe('xbloom-omni');
    expect(switchedSnap.prefs.gear.ble?.['omniGrinderKey']).toBe('timemore-s3');
    expect(switchedSnap.prefs.gear.omniCalibration?.grinderId).toBe(
      'timemore-s3',
    );

    // Real 25-coffee local save fixture check (if present)
    const fixturePath = path.resolve(
      process.cwd(),
      '.local-fixtures/user-save-v6.json',
    );
    if (
      process.env['CI_SKIP_LOCAL_FIXTURES'] !== '1' &&
      fs.existsSync(fixturePath)
    ) {
      const realSnap = importSaveData(fs.readFileSync(fixturePath, 'utf8'));
      expect(realSnap.prefs.gear.omniCalibration?.grinderId).toBe(
        'timemore-s3',
      );
      const realXb = synthesizeBrewRecipe({
        coffee: realSnap.coffees[0]!,
        methodId: 'xbloom',
        techniqueId: 'standard',
        grinderId: 'xbloom-omni',
        omniCalibration: realSnap.prefs.gear.omniCalibration,
        brewDate: '2026-12-30',
      });
      expect(realXb.predictedOpticalD50Um).toBeUndefined();
      expect(realXb.grindUm).toBeGreaterThanOrEqual(500);
      expect(realXb.grindUm).toBeLessThanOrEqual(850);
    }

    // 2. BT-141: clampXBloomCardToAltitude clamps 95°C presets & manual stages to 94°C at 5,280 ft and 91°C/90°C at 8,000–8,660 ft while preserving 'RT' & 'BP'
    const basePreset = BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card;
    const cardWith95AndRt = {
      ...basePreset,
      pours: [
        { ...basePreset.pours[0]!, tempC: 'RT' as const, effectiveTempC: 22 },
        { ...basePreset.pours[1]!, tempC: 95, effectiveTempC: 95 },
        { ...basePreset.pours[2]!, tempC: 'BP' as const, effectiveTempC: 100 },
      ],
    };

    const boil5280C = boilingPointAtAltitudeC(5280 * 0.3048); // ~94.6°C -> cap 94°C
    const clamped5280 = clampXBloomCardToAltitude(cardWith95AndRt, boil5280C);
    expect(clamped5280.pours[0]?.tempC).toBe('RT');
    expect(clamped5280.pours[1]?.tempC).toBe(94);
    expect(clamped5280.pours[1]?.effectiveTempC).toBe(94);
    expect(clamped5280.pours[2]?.tempC).toBe('BP');
    expect(
      clamped5280.notes.some((n) => n.startsWith('Altitude boiling cap:')),
    ).toBe(true);

    const boil8000C = boilingPointAtAltitudeC(8000 * 0.3048); // ~91.8°C -> cap 91°C
    const clamped8000 = clampXBloomCardToAltitude(cardWith95AndRt, boil8000C);
    expect(clamped8000.pours[1]?.tempC).toBe(91);
    expect(clamped8000.pours[1]?.effectiveTempC).toBe(91);

    const boil8660C = boilingPointAtAltitudeC(8660 * 0.3048); // ~91.2°C -> cap 90°C
    const clamped8660 = clampXBloomCardToAltitude(cardWith95AndRt, boil8660C);
    expect(clamped8660.pours[1]?.tempC).toBe(90);
    expect(clamped8660.pours[1]?.effectiveTempC).toBe(90);
  });
});
