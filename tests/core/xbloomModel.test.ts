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
  apportionIntegerPourVolumes,
  buildBrewRecipeFromXBloomCard,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  buildXBloomBleBrewSequence,
  buildXBloomBleCommandPacket,
  bytesToHex,
  computeXBloomBleCrc16,
  computeXBloomNfcCrc8,
  decodeXBloomNfcPayload,
  diagnoseXBloomDialIn,
  encodeXBloomNfcPayload,
  exportSaveV6Json,
  extractXBloomShareId,
  hexToBytes,
  importSaveData,
  lookupXBloomCardByUidOrXid,
  normalizeNfcUid,
  parseXBloomCardToCoffeeAndRecipe,
  parseXBloomCardVaultJson,
  recommendXBloomGrinderRpm,
  removeXBloomBoundCard,
  serializeXBloomCardVaultJson,
  snapXBloomRpm,
  splitVolumeIntoFirmwareSubPackets,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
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
  it('keeps BREW_METHOD_LIST strictly at 14 classic methods while synthesizing integer-exact xBloom cards', () => {
    expect(ALL_BREW_METHOD_IDS).toHaveLength(14);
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
    expect(ALL_BREW_METHOD_IDS).toHaveLength(14);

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
});
