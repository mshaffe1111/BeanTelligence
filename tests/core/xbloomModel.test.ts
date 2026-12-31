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

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  apportionIntegerPourVolumes,
  buildXBloomBleBrewSequence,
  buildXBloomBleCommandPacket,
  bytesToHex,
  computeXBloomBleCrc16,
  computeXBloomNfcCrc8,
  decodeXBloomNfcPayload,
  diagnoseXBloomDialIn,
  encodeXBloomNfcPayload,
  hexToBytes,
  parseXBloomCardToCoffeeAndRecipe,
  recommendXBloomGrinderRpm,
  snapXBloomRpm,
  splitVolumeIntoFirmwareSubPackets,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
  XBLOOM_BLE_COMMANDS,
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
});
