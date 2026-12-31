import { describe, expect, it } from "vitest";
import { createBleHardwareSeam } from "../../src/app/hardware/bleAdapter.ts";
import { createXBloomOrchestrator } from "../../src/app/hardware/xbloomOrchestrator.ts";
import type { XBloomOrchestratorState } from "../../src/app/hardware/xbloomOrchestrator.ts";
import { createLocalPersistence } from "../../src/app/persistence.ts";
import { createStage3DBridge } from "../../src/app/stageBridge.ts";
import { createWorkspaceController } from "../../src/app/workspaceController.ts";
import { BUILTIN_XBLOOM_REFERENCE_CARDS } from "../../src/core/index.ts";
import type { XBloomReadoutTelemetry } from "../../src/scene3d/index.ts";
import {
  ANDROID_APK_DOWNLOAD_URL,
  XBLOOM_CMD,
  XBLOOM_OPTIONAL_SERVICES,
  XBLOOM_REFUSAL_MASKS,
  XBLOOM_UUID,
  buildXBloomLoadFrames,
  bytesToHex,
  crc16Kermit,
  crc16Modbus,
  createGattOpQueue,
  createWebBluetoothXBloomTransport,
  createXBloomBleClient,
  createXBloomStreamAssembler,
  decodeXBloomFrame,
  discoverXBloomGattProfile,
  encodeXBloomRecipeBlob,
  encodeXBloomWireFrame,
  floatToUint32BitsLE,
  gateConsistentXBloomVolumes,
  hexToBytes,
  isAndroidWebBrowser,
  isNativeAndroidApk,
  splitFrameIntoMtuChunks,
} from "../../src/app/hardware/xbloomBle.ts";
import type {
  XBloomBleTransport,
  XBloomGattLink,
  XBloomGattServiceInfo,
  XBloomNativePluginLike,
  XBloomRecipeProfile,
} from "../../src/app/hardware/xbloomBle.ts";
import {
  XBLOOM_NFC_CUP_TYPE,
  XBLOOM_NFC_GRIND_OFFSET,
  XBLOOM_NFC_GRINDER_OFF,
  crc8MaximDow,
  createXBloomNfcController,
  decodeNdefReadingEvent,
  decodeXBloomBleRecipeBlob,
  decodeXBloomCardBytes,
  encodeXBloomCardBytes,
  fetchXBloomCloudRecipe,
  isWebNfcSupported,
  normalizeNfcUidHex,
  parseXBloomSharePayload,
  resolveXBloomRoasterFromXid,
  scanXBloomNfcCard,
  xbloomCardToProfile,
} from "../../src/app/hardware/xbloomNfc.ts";
import { checkForAppUpdate } from "../../src/app/updateCheck.ts";
import type {
  WebNfcReaderLike,
  WebNfcReadingEventLike,
} from "../../src/app/hardware/xbloomNfc.ts";
import {
  lookupXBloomCardByUidOrXid,
  upsertXBloomBoundCard,
} from "../../src/core/xbloom/xbloomCardVault.ts";
import type { XBloomRecipeCard } from "../../src/core/contracts.ts";

// Helper: builds a valid Brewer -> Host 58 02 07 notification frame with CRC-16/KERMIT
function buildDeviceNotifyFrame(
  cmdCode: number,
  payload: Uint8Array,
  statusByte = 0xc2,
): Uint8Array {
  const totalLen = 12 + payload.length;
  const body = new Uint8Array(10 + payload.length);
  const dv = new DataView(body.buffer);
  body[0] = 0x58;
  body[1] = 0x02;
  body[2] = 0x07;
  dv.setUint16(3, cmdCode, true);
  dv.setUint32(5, totalLen, true);
  body[9] = statusByte;
  body.set(payload, 10);
  const crc = crc16Kermit(body);
  const out = new Uint8Array(body.length + 2);
  out.set(body, 0);
  out[body.length] = crc[0];
  out[body.length + 1] = crc[1];
  return out;
}

function makeStandardStudioServices(): readonly XBloomGattServiceInfo[] {
  return [
    {
      uuid: XBLOOM_UUID.PRIMARY_SVC,
      characteristics: [
        {
          uuid: XBLOOM_UUID.VENDOR_WRITE_FFE1,
          properties: { writeWithoutResponse: true, write: true },
        },
        {
          uuid: XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
          properties: { notify: true },
        },
        {
          uuid: XBLOOM_UUID.VENDOR_AUX_FFE3,
          properties: { read: true, writeWithoutResponse: true, write: true, notify: true },
        },
      ],
    },
    {
      uuid: XBLOOM_UUID.OTA_SVC,
      characteristics: [{ uuid: "0000ffe1-0000-1000-8000-00805f9b34fb", properties: { write: true } }],
    },
    {
      uuid: XBLOOM_UUID.DEVICE_INFO_SVC,
      characteristics: [{ uuid: XBLOOM_UUID.FIRMWARE_REV_CHAR, properties: { read: true } }],
    },
  ];
}

const FAST_TIMINGS = {
  notifyStartMs: 80,
  notifyRetryMs: 40,
  notifySettleMs: 0,
  postConnectSettleMs: 0,
  postStatusSettleMs: 0,
  firstWriteMs: 80,
  steadyWriteMs: 80,
  probeReadMs: 60,
  probeWithRespMs: 60,
  resetSettleMs: 5,
  postDiscoverySettleMs: 0,
  chunkGapMs: 0,
  retryBackoffMs: [0, 5, 10] as const,
  echoTimeoutMs: 120,
  pacedStepDelayMs: 5,
  confirmWatchMs: 10,
};

const SAMPLE_STUDIO_PROFILE: XBloomRecipeProfile = {
  name: "Ethiopia Worka Washed",
  model: "studio",
  vessel: "omni2",
  doseG: 15,
  ratio: 16,
  grindStep: 58,
  grindRpm: 90,
  grinderOn: true,
  pours: [
    { volumeMl: 45, tempC: 94, pattern: "spiral", agitation: "after", pauseS: 30, flowRateMls: 3.2 },
    { volumeMl: 95, tempC: 93, pattern: "circular", agitation: "none", pauseS: 15, flowRateMls: 3.1 },
    { volumeMl: 100, tempC: 91, pattern: "center", agitation: "none", pauseS: 0, flowRateMls: 3.0 },
  ],
};

describe("xBloom BLE Hardware Protocol & Framing (Hardware-Verified V12.0D.500)", () => {
  it("matches every golden HCI snoop packet vector byte-for-byte (8100, 8102, 8104, 8002, 8022, 11511 Pro/Easy)", () => {
    expect(bytesToHex(encodeXBloomWireFrame(XBLOOM_CMD.HANDSHAKE, [185, 1]))).toBe(
      "580101a41f1400000001b900000001000000bdd1",
    );
    expect(bytesToHex(encodeXBloomWireFrame(XBLOOM_CMD.BYPASS_DOSE, [0, 0, 16]))).toBe(
      "580101a61f1800000001000000000000000010000000088c",
    );
    expect(
      bytesToHex(
        encodeXBloomWireFrame(XBLOOM_CMD.SET_CUP, [
          floatToUint32BitsLE(200.0),
          floatToUint32BitsLE(80.0),
        ]),
      ),
    ).toBe("580101a81f1400000001000048430000a0422a0f");
    expect(bytesToHex(encodeXBloomWireFrame(XBLOOM_CMD.EXECUTE))).toBe(
      "580101421f0c000000017fcf",
    );
    expect(bytesToHex(encodeXBloomWireFrame(XBLOOM_CMD.BACK_TO_HOME))).toBe(
      "580101561f0c00000001c015",
    );
    expect(bytesToHex(encodeXBloomWireFrame(XBLOOM_CMD.QUIT_BREWER))).toBe(
      "5801014d1f0c000000018bd6",
    );
    expect(
      bytesToHex(
        encodeXBloomWireFrame(XBLOOM_CMD.MODE_TYPE, hexToBytes("00000000"), { frameType: 2 }),
      ),
    ).toBe("580102f72c1000000001000000002a90");
    expect(
      bytesToHex(
        encodeXBloomWireFrame(XBLOOM_CMD.MODE_TYPE, hexToBytes("91327856"), { frameType: 2 }),
      ),
    ).toBe("580102f72c100000000191327856ff58");
  });

  it("slices >20B frames into standalone ArrayBuffer-backed <=20B ATT-0x52 chunks without byte loss", () => {
    const bypass24 = encodeXBloomWireFrame(XBLOOM_CMD.BYPASS_DOSE, [0, 0, 16]);
    expect(bypass24.length).toBe(24);
    const chunks24 = splitFrameIntoMtuChunks(bypass24, 20);
    expect(chunks24.map((c) => c.length)).toEqual([20, 4]);
    for (const c of chunks24) {
      expect(c.byteOffset).toBe(0);
      expect(c.byteLength).toBe(c.buffer.byteLength);
      expect(c.byteLength).toBeLessThanOrEqual(20);
    }

    const loadBundle = buildXBloomLoadFrames(SAMPLE_STUDIO_PROFILE);
    const recipeFrame = loadBundle.frames[3]!.frame;
    expect(recipeFrame.length).toBeGreaterThan(20);
    const recipeChunks = splitFrameIntoMtuChunks(recipeFrame, 20);
    expect(recipeChunks.length).toBeGreaterThanOrEqual(2);
    const rejoined = new Uint8Array(recipeChunks.reduce((s, c) => s + c.length, 0));
    let off = 0;
    for (const c of recipeChunks) {
      expect(c.byteOffset).toBe(0);
      expect(c.byteLength).toBeLessThanOrEqual(20);
      rejoined.set(c, off);
      off += c.length;
    }
    expect(bytesToHex(rejoined)).toBe(bytesToHex(recipeFrame));
  });

  it("encodes Studio whole-bean (8001), pre-ground (8004), Original (1-30), large >127mL pours, and float32 volume gating", () => {
    const gated = gateConsistentXBloomVolumes([45, 95, 100], 15);
    expect(gated.ratioX10).toBe(160);
    expect(gated.intVols.reduce((a, b) => a + b, 0)).toBe(240);

    // Whole-bean Studio Omni <= 18g -> 8001 + cup range 110/90
    const studioBundle = buildXBloomLoadFrames(SAMPLE_STUDIO_PROFILE);
    expect(studioBundle.frames.map((f) => f.code)).toEqual([8100, 8102, 8104, 8001]);
    expect(studioBundle.meta.preGround).toBe(false);
    expect(studioBundle.meta.grindByte).toBe(58);
    expect(studioBundle.meta.rpmByte).toBe(90);
    expect(studioBundle.meta.totalMl).toBe(240);
    // Verify 8104 cup range is 110.0 / 90.0 for Omni <= 18g
    const cupDv = new DataView(studioBundle.frames[2]!.frame.buffer);
    expect(cupDv.getFloat32(10, true)).toBeCloseTo(110.0, 2);
    expect(cupDv.getFloat32(14, true)).toBeCloseTo(90.0, 2);

    // Pre-Ground -> 8004 + grindByte 0xFE + rpmByte 0x00
    const pgBlob = encodeXBloomRecipeBlob(SAMPLE_STUDIO_PROFILE, { preGround: true });
    expect(pgBlob.recipeCmd).toBe(XBLOOM_CMD.RECIPE_NO_GRIND);
    expect(pgBlob.grindByte).toBe(0xfe);
    expect(pgBlob.rpmByte).toBe(0x00);

    // xBloom Original clamped to 1..30 & 90 RPM + third_party locks agitation OFF + >127mL split (300 -> 127+127+46)
    const bigOriginal = encodeXBloomRecipeBlob({
      model: "original",
      vessel: "third_party",
      doseG: 20,
      ratio: 18,
      grindStep: 75,
      grindRpm: 120,
      grinderOn: true,
      pours: [
        { volumeMl: 60, tempC: "RT", pattern: "river", agitation: "both", pauseS: 20, flowRateMls: 3.5 },
        { volumeMl: 300, tempC: "BP", pattern: "center", agitation: "after", pauseS: 0, flowRateMls: 3.0 },
      ],
    });
    expect(bigOriginal.grindByte).toBe(30);
    expect(bigOriginal.rpmByte).toBe(90);
    // First pour: RT=20, river=1, agitation locked off=0
    expect(bigOriginal.blob[2]).toBe(20);
    expect(bigOriginal.blob[3]).toBe(1);
    expect(bigOriginal.blob[4]).toBe(0);
    // Second pour (300mL) splits into 127 + 127 + 46 substeps at BP=98
    const partsSlice = bigOriginal.blob.subarray(1, 1 + bigOriginal.blob[0]!);
    expect(partsSlice[8]).toBe(127);
    expect(partsSlice[9]).toBe(98);
    expect(partsSlice[12]).toBe(127);
    expect(partsSlice[16]).toBe(46);
  });

  it("reassembles split & coalesced FFE2 telemetry streams and decodes golden MachineInfo, weight, water, refusals & legacy 58 42 frames", () => {
    // 1. Live scale weight (20501, 142.4g) + water volume (40523, 185000 uL = 185.0 mL) coalesced and split across 7-byte chunks
    const wPayload = new Uint8Array(4);
    new DataView(wPayload.buffer).setFloat32(0, 142.4, true);
    const scaleFrame = buildDeviceNotifyFrame(20501, wPayload, 0xc1);

    const mlPayload = new Uint8Array(4);
    new DataView(mlPayload.buffer).setFloat32(0, 185000, true);
    const waterFrame = buildDeviceNotifyFrame(40523, mlPayload, 0xc1);

    const combined = new Uint8Array(scaleFrame.length + waterFrame.length);
    combined.set(scaleFrame, 0);
    combined.set(waterFrame, scaleFrame.length);

    const assembler = createXBloomStreamAssembler(1024);
    const decoded = [];
    for (let off = 0; off < combined.length; off += 7) {
      decoded.push(...assembler.push(combined.subarray(off, Math.min(combined.length, off + 7))));
    }
    expect(decoded).toHaveLength(2);
    expect(decoded[0]?.packetType).toBe("scale");
    expect(decoded[0]?.weightG).toBe(142.4);
    expect(decoded[1]?.packetType).toBe("water");
    expect(decoded[1]?.waterMl).toBe(185);

    // 2. MachineInfo 40521 (serial J15A01F5AW016, firmware V12.0D.500, water ok, grind 63, auto mode)
    const infoPayload = new Uint8Array(55);
    const enc = new TextEncoder();
    infoPayload.set(enc.encode("J15A01F5AW016"), 0);
    infoPayload.fill(0xff, 13, 19);
    infoPayload.set(enc.encode("V12.0D.500"), 19);
    infoPayload[33] = 1;
    infoPayload[37] = 93; // 93 - 30 = 63
    infoPayload.set(hexToBytes("91327856"), 51);
    const infoDecoded = decodeXBloomFrame(buildDeviceNotifyFrame(40521, infoPayload, 0xc1));
    expect(infoDecoded?.packetType).toBe("machine_info");
    expect(infoDecoded?.serial).toBe("J15A01F5AW016");
    expect(infoDecoded?.fwVersion).toBe("V12.0D.500");
    expect(infoDecoded?.waterEnough).toBe(true);
    expect(infoDecoded?.grindSizeCurrent).toBe(63);
    expect(infoDecoded?.mode).toBe("auto");

    // 3. 24-bit command refusal mask at payload[12..14]: 0x000040 = no_water
    const refPayload = new Uint8Array(16);
    refPayload[14] = 0x40;
    const refDecoded = decodeXBloomFrame(buildDeviceNotifyFrame(8001, refPayload, 0xc2));
    expect(refDecoded?.refusal).toBe("no_water");
    expect(refDecoded?.stage).toBe("error");

    // 4. Legacy xBloom Original 0x58 0x42 + CRC16-MODBUS frame
    const legBody = Uint8Array.from([0x58, 0x42, 0x41, 0x05, 0x03, 93, 0x05, 0x78, 0x02]);
    const legCrc = crc16Modbus(legBody);
    const legFrame = Uint8Array.from([...legBody, legCrc[0], legCrc[1]]);
    const legDecoded = decodeXBloomFrame(legFrame);
    expect(legDecoded?.stage).toBe("pouring");
    expect(legDecoded?.tempC).toBe(93);
    expect(legDecoded?.weightG).toBe(140);
    expect(legDecoded?.pourIndex).toBe(2);
  });

  it("enforces strict single-concurrency serialization in gattOpMutex and skips OTA in multi-service discovery", async () => {
    const q = createGattOpQueue(0, 500);
    const order: number[] = [];
    await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        q.enqueue(async () => {
          await new Promise((r) => setTimeout(r, 2));
          order.push(idx);
          return idx;
        }),
      ),
    );
    expect(q.getMaxConcurrent()).toBe(1);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

    const profile = discoverXBloomGattProfile(makeStandardStudioServices());
    expect(profile?.writeServiceUuid).toBe(XBLOOM_UUID.PRIMARY_SVC);
    expect(profile?.writeUuid).toBe(XBLOOM_UUID.VENDOR_WRITE_FFE1);
    expect(profile?.notifyUuid).toBe(XBLOOM_UUID.VENDOR_NOTIFY_FFE2);
    expect(profile?.readProbeUuid).toBe(XBLOOM_UUID.VENDOR_AUX_FFE3);
    expect(XBLOOM_OPTIONAL_SERVICES).toContain(XBLOOM_UUID.PRIMARY_SVC);
    expect(XBLOOM_OPTIONAL_SERVICES).toContain(XBLOOM_UUID.SHORT_FFE0_SVC);
    expect(XBLOOM_REFUSAL_MASKS.some(([mask, kind]) => mask === 0x000040 && kind === "no_water")).toBe(true);
    const defaultTransport = createWebBluetoothXBloomTransport();
    expect(defaultTransport.kind).toBe("web-bluetooth");
    expect(defaultTransport.isSupported()).toBe(false);
  });

  it("executes full mock GATT connect (with retry) -> 8100 handshake -> pushRecipe -> startBrew -> live telemetry -> stop -> disconnect", async () => {
    const writtenChunks: Array<{ bytes: Uint8Array; withoutResponse: boolean }> = [];
    const rxHook: { emit: ((chunk: Uint8Array) => void) | null } = { emit: null };
    let connectAttempts = 0;

    // Reassemble incoming chunks on the mock peripheral so it echoes verified ACKs per command
    let rxAcc = new Uint8Array(0);
    const feedMockPeripheral = (chunk: Uint8Array): void => {
      const next = new Uint8Array(rxAcc.length + chunk.length);
      next.set(rxAcc, 0);
      next.set(chunk, rxAcc.length);
      rxAcc = next;
      if (rxAcc.length >= 9 && rxAcc[0] === 0x58) {
        const len = new DataView(rxAcc.buffer, rxAcc.byteOffset, rxAcc.byteLength).getUint32(5, true);
        if (rxAcc.length >= len) {
          const frame = rxAcc.subarray(0, len);
          const cmd = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint16(3, true);
          rxAcc = rxAcc.slice(len);
          queueMicrotask(() => {
            rxHook.emit?.(buildDeviceNotifyFrame(cmd, new Uint8Array(0), 0xc2));
          });
        }
      }
    };

    const transport: XBloomBleTransport = {
      kind: "mock",
      isSupported: () => true,
      async requestDevice() {
        return { deviceId: "xb-dev-1", name: "XBLOOM J15TEST" };
      },
      async connectGatt(dev): Promise<XBloomGattLink> {
        connectAttempts += 1;
        if (connectAttempts === 1) {
          throw new Error("NetworkError: transient GATT disconnect during initial connect");
        }
        let alive = true;
        return {
          deviceId: dev.deviceId,
          name: dev.name,
          isConnected: () => alive,
          discoverServices: async () => makeStandardStudioServices(),
          getCharacteristicProperties: () => ({ writeWithoutResponse: true, write: true }),
          async startNotifications(_s, _c, onBytes) {
            rxHook.emit = onBytes;
          },
          async read() {
            return Uint8Array.from([0x01, 0x02]);
          },
          async write(_s, _c, bytes, opts) {
            writtenChunks.push({ bytes: bytes.slice(), withoutResponse: opts.withoutResponse });
            feedMockPeripheral(bytes);
            return true;
          },
          async resetConnection() {
            alive = true;
          },
          async disconnect() {
            alive = false;
            rxHook.emit = null;
          },
        };
      },
    };

    const client = createXBloomBleClient({ transport, timings: FAST_TIMINGS });
    const st = await client.connect();
    expect(connectAttempts).toBe(2);
    expect(st.connected).toBe(true);
    expect(st.handshakeOk).toBe(true);
    expect(st.notifyMode).toBe("notify");
    expect(st.writeMode).toBe("without-response");

    const pushRes = await client.pushRecipe(SAMPLE_STUDIO_PROFILE);
    expect(pushRes.ok).toBe(true);
    expect(pushRes.armed).toBe(true);
    expect(pushRes.echoedCount).toBe(4);
    expect(pushRes.recipeCmd).toBe(XBLOOM_CMD.RECIPE_GRIND);
    expect(writtenChunks.every((c) => c.bytes.length <= 20 && c.withoutResponse)).toBe(true);

    const startRes = await client.startBrew();
    expect(startRes.ok).toBe(true);
    expect(startRes.started).toBe(true);

    // Emit live scale & water notifications
    const wPay = new Uint8Array(4);
    new DataView(wPay.buffer).setFloat32(0, 62.5, true);
    rxHook.emit?.(buildDeviceNotifyFrame(20501, wPay, 0xc1));
    expect(client.getState().weightG).toBe(62.5);

    expect(await client.pauseBrew()).toBe(true);
    expect(client.getState().stage).toBe("paused");
    expect(await client.resumeBrew()).toBe(true);
    expect(client.getState().stage).toBe("pouring");
    expect(await client.tareScale()).toBe(true);
    expect(client.getState().weightG).toBe(0);
    expect(await client.stopBrew()).toBe(true);
    expect(client.getState().stage).toBe("idle");

    expect(client.getBleDiagnosticLog().length).toBeGreaterThanOrEqual(5);
    await client.disconnect();
    expect(client.getState().connected).toBe(false);
    client.dispose();
  });

  it("BT-184 XBLOOM 67V093 replay: FFE2 timeout retries once -> clean paced connect with ZERO FFE3 reads, ZERO ATT 0x12 writes, and 0xA4 -> 0x56 handshake", async () => {
    let resetCount = 0;
    let notifyAttempts = 0;
    let ffe3ReadCount = 0;
    let withResponseWriteCount = 0;
    const writtenCmds: number[] = [];

    const real67v093Transport: XBloomBleTransport = {
      kind: "mock",
      isSupported: () => true,
      async requestDevice() {
        return { deviceId: "xb-67v093", name: "XBLOOM 67V093" };
      },
      async connectGatt(dev): Promise<XBloomGattLink> {
        let alive = true;
        return {
          deviceId: dev.deviceId,
          name: dev.name,
          isConnected: () => alive,
          discoverServices: async () => makeStandardStudioServices(),
          async startNotifications() {
            notifyAttempts += 1;
            throw new Error("FFE2 startNotifications timed out after 6000ms");
          },
          async read(_s, c) {
            if (c === XBLOOM_UUID.VENDOR_AUX_FFE3) ffe3ReadCount += 1;
            throw new Error("FFE3 is NOT readable");
          },
          async write(_s, _c, bytes, opts) {
            if (!opts.withoutResponse) {
              withResponseWriteCount += 1;
              throw new Error("FFE1 rejects ATT 0x12 writeWithResponse");
            }
            if (bytes.length >= 5 && bytes[0] === 0x58) {
              writtenCmds.push(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(3, true));
            }
            return true;
          },
          async resetConnection() {
            resetCount += 1;
            alive = true;
          },
          async disconnect() {
            alive = false;
          },
        };
      },
    };

    const client = createXBloomBleClient({ transport: real67v093Transport, timings: FAST_TIMINGS });
    const st = await client.connect();
    expect(notifyAttempts).toBe(2);
    expect(resetCount).toBe(2);
    expect(ffe3ReadCount).toBe(0);
    expect(withResponseWriteCount).toBe(0);
    expect(writtenCmds).toEqual([XBLOOM_CMD.HANDSHAKE, XBLOOM_CMD.BACK_TO_HOME]);
    expect(st.connected).toBe(true);
    expect(st.writeReady).toBe(true);
    expect(st.notifyMode).toBe("paced");
    expect(st.writeMode).toBe("without-response");
    expect(st.lastErrorCode).toBe("");
    client.dispose();
  });

  it("BT-184 targeted 0xE0FF discovery skips getPrimaryServices() storm and decodes 40501 machine-top Pod XID, 8105..8109 knobs & full 8023 status map", async () => {
    // 1. Targeted PRIMARY_SVC discovery NEVER invokes getPrimaryServices() when FFE1 is found on 0xE0FF
    const origBt = (navigator as Navigator & { bluetooth?: unknown }).bluetooth;
    let getPrimaryServicesCalls = 0;
    let getPrimaryServiceCalls: string[] = [];
    try {
      const ffe1Char = {
        uuid: XBLOOM_UUID.VENDOR_WRITE_FFE1,
        properties: { writeWithoutResponse: true },
        writeValueWithoutResponse: async () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
      const ffe2Char = {
        uuid: XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
        properties: { notify: true },
        startNotifications: async () => ffe2Char,
        stopNotifications: async () => ffe2Char,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: {
          requestDevice: async () => ({
            id: "xb-targeted-1",
            name: "XBLOOM 67V093",
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            gatt: {
              connected: true,
              connect: async () => ({
                connected: true,
                disconnect: () => undefined,
                getPrimaryServices: async () => {
                  getPrimaryServicesCalls += 1;
                  return [];
                },
                getPrimaryService: async (uuid: string) => {
                  getPrimaryServiceCalls.push(uuid);
                  if (uuid === XBLOOM_UUID.PRIMARY_SVC) {
                    return {
                      uuid: XBLOOM_UUID.PRIMARY_SVC,
                      getCharacteristics: async () => [ffe1Char, ffe2Char],
                    };
                  }
                  throw new Error("Service not found");
                },
              }),
              disconnect: () => undefined,
            },
          }),
        },
      });
      const webTransport = createWebBluetoothXBloomTransport();
      const dev = await webTransport.requestDevice();
      const link = await webTransport.connectGatt(dev, () => undefined);
      const svcs = await link.discoverServices(XBLOOM_OPTIONAL_SERVICES);
      expect(svcs).toHaveLength(1);
      expect(svcs[0]!.uuid).toBe(XBLOOM_UUID.PRIMARY_SVC);
      expect(getPrimaryServiceCalls).toEqual([XBLOOM_UUID.PRIMARY_SVC]);
      expect(getPrimaryServicesCalls).toBe(0);
      await link.disconnect();
    } finally {
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: origBt,
      });
    }

    // 2. Decode 40501 NOTIFY_PODS, 8105..8109 live knob readbacks, and full 8023 status codes
    const enc = new TextEncoder();
    const podPayload = new Uint8Array(12);
    podPayload.set(enc.encode("VER001"), 0);
    const podFrame = decodeXBloomFrame(buildDeviceNotifyFrame(40501, podPayload, 0xc1));
    expect(podFrame?.packetType).toBe("telemetry");
    expect(podFrame?.scannedPodId).toBe("VER001");

    const u32 = (n: number): Uint8Array => {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setUint32(0, n, true);
      return b;
    };
    const f32 = (n: number): Uint8Array => {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setFloat32(0, n, true);
      return b;
    };
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8105, u32(62), 0xc1))?.grindSizeCurrent).toBe(62);
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8106, u32(80), 0xc1))?.grindRpmCurrent).toBe(80);
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8108, u32(93), 0xc1))?.tempC).toBe(93);
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8108, u32(200), 0xc1))?.tempC).toBe(93);
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8109, f32(16.5), 0xc1))?.ratioCurrent).toBe(16.5);

    const lowWater = decodeXBloomFrame(buildDeviceNotifyFrame(8023, u32(0x0c), 0xc1));
    expect(lowWater?.stage).toBe("error");
    expect(lowWater?.refusal).toBe("no_water");
    const noBeans = decodeXBloomFrame(buildDeviceNotifyFrame(8023, u32(0x0f), 0xc1));
    expect(noBeans?.stage).toBe("error");
    expect(noBeans?.refusal).toBe("no_beans");
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8023, u32(0x3b), 0xc1))?.stage).toBe("pouring");
    expect(decodeXBloomFrame(buildDeviceNotifyFrame(8023, u32(0x24), 0xc1))?.stage).toBe("done");
  });
});

describe("xBloom Web NFC (NDEFReader) & Universal Share-Payload Decoder", () => {
  it("round-trips physical ISO-15693 card binary payloads with CRC-8/MAXIM-DOW (whole bean, grinder OFF 0x29, tea long steep & stripped hex)", () => {
    const fakeSig = new Uint8Array(32).map((_, i) => (i * 7 + 3) & 0xff);
    const fullBytes = encodeXBloomCardBytes(SAMPLE_STUDIO_PROFILE, {
      xid: "W0RKA1",
      signature32: fakeSig,
      includeSignature: true,
    });

    // Check CRC-8 byte validity
    const expectedCrc = crc8MaximDow(fullBytes.subarray(0, fullBytes.length - 1));
    expect(fullBytes[fullBytes.length - 1]).toBe(expectedCrc);

    const decoded = decodeXBloomCardBytes(fullBytes, { uid: "04:a3:2b:81:48:2a:80" });
    expect(decoded?.ok).toBe(true);
    expect(decoded?.format).toBe("xbloom-card-binary");
    expect(decoded?.checksumValid).toBe(true);
    expect(decoded?.uid).toBe("04:a3:2b:81:48:2a:80");
    expect(decoded?.xid).toBe("W0RKA1");
    expect(decoded?.xbloomProfile?.doseG).toBe(15);
    expect(decoded?.xbloomProfile?.ratio).toBe(16);
    expect(decoded?.xbloomProfile?.grindStep).toBe(58);
    expect(decoded?.xbloomProfile?.grindRpm).toBe(90);
    expect(decoded?.xbloomProfile?.pours).toHaveLength(3);
    expect(decoded?.xbloomProfile?.pours[0]?.pattern).toBe("spiral");
    expect(decoded?.xbloomProfile?.pours[0]?.agitation).toBe("after");
    expect(decoded?.xbloomProfile?.pours[0]?.pauseS).toBe(30);

    // Pre-Ground (grinder OFF 0x29) + Tea long-steep >255s (300s = 5 min)
    const teaOffBytes = encodeXBloomCardBytes(
      {
        vessel: "tea",
        doseG: 5,
        ratio: 18,
        preGround: true,
        pours: [{ volumeMl: 90, tempC: 88, pattern: "center", agitation: "none", pauseS: 300, flowRateMls: 3.0 }],
      },
      { xid: "TEA01", includeSignature: true },
    );
    const decodedTea = decodeXBloomCardBytes(teaOffBytes);
    expect(decodedTea?.ok).toBe(true);
    expect(decodedTea?.xbloomProfile?.vessel).toBe("tea");
    expect(decodedTea?.xbloomProfile?.pours[0]?.pauseS).toBe(300);

    const pgCardBytes = encodeXBloomCardBytes(
      { ...SAMPLE_STUDIO_PROFILE, preGround: true, grinderOn: false },
      { includeSignature: true },
    );
    const decodedPg = decodeXBloomCardBytes(pgCardBytes);
    expect(decodedPg?.xbloomProfile?.preGround).toBe(true);
    expect(decodedPg?.xbloomProfile?.grinderOn).toBe(false);

    // Raw BLE recipe blob hex decode (including >127mL chunked pour)
    const bleBlob = encodeXBloomRecipeBlob({
      ...SAMPLE_STUDIO_PROFILE,
      pours: [
        { volumeMl: 50, tempC: 93, pattern: "spiral", agitation: "after", pauseS: 25, flowRateMls: 3.2 },
        { volumeMl: 190, tempC: 91, pattern: "center", agitation: "none", pauseS: 0, flowRateMls: 3.0 },
      ],
    });
    const decodedBlob = decodeXBloomBleRecipeBlob(bleBlob.blob);
    expect(decodedBlob?.ok).toBe(true);
    expect(decodedBlob?.format).toBe("xbloom-ble-blob");
    expect(decodedBlob?.xbloomProfile?.pours[1]?.volumeMl).toBe(190);
  });

  it("decodes live Web NFC NDEFReader reading events across url, mime JSON, binary card, text, smart-poster & non-NDEF ISO-15693 UID tags", async () => {
    const enc = new TextEncoder();

    const makeMockReader = (trigger: (emitReading: (ev: WebNfcReadingEventLike) => void, emitErr: () => void) => void): WebNfcReaderLike => {
      let onRead: ((ev: WebNfcReadingEventLike) => void) | null = null;
      let onErr: ((ev: Event) => void) | null = null;
      return {
        addEventListener(type, fn) {
          if (type === "reading") onRead = fn as (ev: WebNfcReadingEventLike) => void;
          if (type === "readingerror") onErr = fn as (ev: Event) => void;
        },
        removeEventListener(type) {
          if (type === "reading") onRead = null;
          if (type === "readingerror") onErr = null;
        },
        async scan() {
          queueMicrotask(() => {
            trigger(
              (ev) => onRead?.(ev),
              () => onErr?.(new Event("readingerror")),
            );
          });
        },
      };
    };

    // 1. NDEF URL record via scanXBloomNfcCard
    const urlRes = await scanXBloomNfcCard({
      readerFactory: () =>
        makeMockReader((emitReading) => {
          emitReading({
            serialNumber: "04:11:22:33:44:55:66",
            message: {
              records: [
                {
                  recordType: "url",
                  data: enc.encode(
                    "https://share-h5.xbloom.com/?id=RSA_TOKEN_123&roaster=Sey&coffee=Worka%20Sakaro&origin=Ethiopia&region=Yirgacheffe&process=washed&roast=light&dose=15&ratio=16&grind=60&rpm=90&pours=45@94:spiral:30,95@93:circular:15,100@91:center:0",
                  ),
                },
              ],
            },
          });
        }),
    });
    expect(urlRes.ok).toBe(true);
    expect(urlRes.format).toBe("xbloom-share-url");
    expect(urlRes.uid).toBe("04:11:22:33:44:55:66");
    expect(urlRes.shareId).toBe("RSA_TOKEN_123");
    expect(urlRes.coffeeBagHint.roaster).toBe("Sey");
    expect(urlRes.coffeeBagHint.name).toBe("Worka Sakaro");
    expect(urlRes.coffeeBagHint.origin).toBe("Ethiopia");
    expect(urlRes.coffeeBagHint.region).toBe("Yirgacheffe");
    expect(urlRes.coffeeBagHint.process).toBe("washed");
    expect(urlRes.coffeeBagHint.roastLevel).toBe("light");
    expect(urlRes.xbloomProfile?.grindStep).toBe(60);
    expect(urlRes.xbloomProfile?.pours).toHaveLength(3);

    // 2. NDEF MIME application/json (cloud recipeVo verifying cloud pattern mapping 1=center, 2=spiral, 3=circular)
    const cloudEventRes = decodeNdefReadingEvent({
      serialNumber: "04:aa:bb:cc",
      message: {
        records: [
          {
            recordType: "mime",
            mediaType: "application/json",
            data: enc.encode(
              JSON.stringify({
                recipeVo: {
                  theName: "La Cabra | El Paraiso",
                  dose: 15,
                  grandWater: 16,
                  grinderSize: 55,
                  isSetGrinderSize: 1,
                  rpm: 80,
                  cupType: 2,
                  podsVo: {
                    id: "EP2026",
                    origin: "Colombia",
                    region: "Cauca",
                    process: "Thermal Shock",
                    roast: "Light",
                  },
                  pourList: [
                    { volume: 45, temperature: 93, flowRate: 3.2, pattern: 2, pausing: 30, isEnableVibrationAfter: 1 },
                    { volume: 95, temperature: 92, flowRate: 3.0, pattern: 3, pausing: 15 },
                    { volume: 100, temperature: 90, flowRate: 3.0, pattern: 1, pausing: 0 },
                  ],
                },
              }),
            ),
          },
        ],
      },
    });
    expect(cloudEventRes.ok).toBe(true);
    expect(cloudEventRes.format).toBe("xbloom-cloud-json");
    expect(cloudEventRes.xid).toBe("EP2026");
    expect(cloudEventRes.coffeeBagHint.roaster).toBe("La Cabra");
    expect(cloudEventRes.coffeeBagHint.name).toBe("El Paraiso");
    expect(cloudEventRes.coffeeBagHint.region).toBe("Cauca");
    expect(cloudEventRes.coffeeBagHint.process).toBe("thermal_shock");
    expect(cloudEventRes.xbloomProfile?.pours.map((p) => p.pattern)).toEqual([
      "spiral",
      "circular",
      "center",
    ]);

    // 3. NDEF binary MIME card payload
    const rawCardBytes = encodeXBloomCardBytes(SAMPLE_STUDIO_PROFILE, { xid: "NFC99" });
    const binRes = decodeNdefReadingEvent({
      serialNumber: "e0:04:01:50",
      message: {
        records: [
          {
            recordType: "mime",
            mediaType: "application/vnd.xbloom.card",
            data: rawCardBytes,
          },
        ],
      },
    });
    expect(binRes.ok).toBe(true);
    expect(binRes.format).toBe("xbloom-card-binary");
    expect(binRes.xid).toBe("NFC99");

    // 4. Non-NDEF factory ISO-15693 card (UID only, empty records) -> honest fallback guidance + debug summary
    const rawIsoRes = decodeNdefReadingEvent({
      serialNumber: "e0:04:01:50:ab:cd:ef:12",
      message: { records: [] },
    });
    expect(rawIsoRes.ok).toBe(false);
    expect(rawIsoRes.format).toBe("iso15693-raw-non-ndef");
    expect(rawIsoRes.uid).toBe("E0:04:01:50:AB:CD:EF:12");
    expect(rawIsoRes.ndefDebugSummary).toContain("records=0");
    expect(rawIsoRes.fallbackHint).toContain("connected xBloom");

    // 5. iOS / Desktop share-payload paste fallback + cloud fetch mock
    const pastedUrl = parseXBloomSharePayload(
      "Try this brew on xBloom: https://share-h5.xbloom.com/?id=ABC_987654321",
    );
    expect(pastedUrl.ok).toBe(true);
    expect(pastedUrl.shareId).toBe("ABC_987654321");

    const pastedHex = parseXBloomSharePayload(bytesToHex(rawCardBytes));
    expect(pastedHex.ok).toBe(true);
    expect(pastedHex.xid).toBe("NFC99");

    const fetched = await fetchXBloomCloudRecipe("EP2026", async () =>
      new Response(
        JSON.stringify({
          recipeVo: {
            theName: "Onyx | Geometry",
            dose: 16,
            grandWater: 16,
            grinderSize: 62,
            isSetGrinderSize: 1,
            rpm: 90,
            cupType: 2,
            pourList: [{ volume: 256, temperature: 93, flowRate: 3.1, pattern: 2, pausing: 0 }],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    expect(fetched.ok).toBe(true);
    expect(fetched.coffeeBagHint.roaster).toBe("Onyx");
    expect(fetched.xbloomProfile?.doseG).toBe(16);

    // 6. Hardware seam wiring exposes live xbloom & nfc controllers cleanly
    expect(isWebNfcSupported()).toBe(false);
    expect(XBLOOM_NFC_CUP_TYPE.OMNI).toBe(0x02);
    expect(XBLOOM_NFC_GRIND_OFFSET).toBe(40);
    expect(XBLOOM_NFC_GRINDER_OFF).toBe(41);
    const seam = createBleHardwareSeam();
    expect(seam.nfc.parseSharePayload("xid:W0RKA1").xid).toBe("W0RKA1");
    expect(seam.xbloom.getState().stage).toBe("idle");
    const ctrl = createXBloomNfcController();
    expect(ctrl.encodeCardBytes(SAMPLE_STUDIO_PROFILE).length).toBeGreaterThan(44);
    ctrl.dispose();
    seam.dispose();
  });

  it("resolves bound non-NDEF physical ISO-15693 xBloom cards instantaneously offline via UID vault lookup", async () => {
    const boundCard: XBloomRecipeCard = {
      id: "xb-iso-card-1",
      xid: "ISO156",
      title: "La Cabra | Finca Hartmann",
      model: "studio",
      cupType: "omni_dripper_2",
      doseG: 16,
      totalWaterMl: 256,
      carafeIceG: 0,
      ratio: 16,
      useBuiltInGrinder: true,
      grindSize: 61,
      predictedMicrons: 620,
      rpm: 80,
      rpmReason: "Low-fines floral clarity.",
      pours: [
        {
          pourNumber: 1,
          label: "Bloom",
          volumeMl: 48,
          tempC: 94,
          effectiveTempC: 94,
          flowRateMlPerS: 3.1,
          pattern: "spiral",
          hardwarePatternCode: 2,
          pauseS: 30,
          agitation: "after",
          hardwareAgitationMask: 2,
          firmwareSubPacketsMl: [48],
        },
        {
          pourNumber: 2,
          label: "River Pour",
          volumeMl: 208,
          tempC: 92,
          effectiveTempC: 92,
          flowRateMlPerS: 3.0,
          pattern: "river",
          hardwarePatternCode: 1,
          pauseS: 0,
          agitation: "none",
          hardwareAgitationMask: 0,
          firmwareSubPacketsMl: [127, 81],
        },
      ],
      estimatedTotalTimeS: 180,
      bypassWaterMl: 0,
      notes: [],
      warnings: [],
      evidenceTier: "physics_model",
    };

    const directProfile = xbloomCardToProfile(boundCard);
    expect(directProfile.vessel).toBe("omni2");
    expect(directProfile.grindStep).toBe(61);
    expect(directProfile.pours[1]?.pattern).toBe("circular");

    const vault = upsertXBloomBoundCard(
      {},
      {
        uid: "e0:04:01:50:ab:cd:ef:12",
        card: boundCard,
        bag: { roaster: "La Cabra", name: "Finca Hartmann", origin: "Panama", region: "Boquete" },
        shareUrl: "https://share-h5.xbloom.com/?id=HARTMANN",
      },
    );

    const makeRawIsoReader = (): WebNfcReaderLike => {
      let onRead: ((ev: WebNfcReadingEventLike) => void) | null = null;
      return {
        addEventListener(type, fn) {
          if (type === "reading") onRead = fn as (ev: WebNfcReadingEventLike) => void;
        },
        removeEventListener(type) {
          if (type === "reading") onRead = null;
        },
        async scan() {
          queueMicrotask(() => {
            onRead?.({
              serialNumber: "e0:04:01:50:ab:cd:ef:12",
              message: { records: [] },
            });
          });
        },
      };
    };

    // Without vault binding -> honest iso15693-raw-non-ndef fallback
    const unboundRes = await scanXBloomNfcCard({ readerFactory: makeRawIsoReader });
    expect(unboundRes.ok).toBe(false);
    expect(unboundRes.format).toBe("iso15693-raw-non-ndef");

    // With vault lookup wired -> instant offline full coffee + multi-pour resolution!
    const ctrl = createXBloomNfcController({ readerFactory: makeRawIsoReader });
    ctrl.setVaultLookup((query) => lookupXBloomCardByUidOrXid(vault, query));
    const boundRes = await ctrl.scanCard();
    expect(boundRes.ok).toBe(true);
    expect(boundRes.format).toBe("xbloom-vault-uid");
    expect(boundRes.uid).toBe("E0:04:01:50:AB:CD:EF:12");
    expect(boundRes.xid).toBe("ISO156");
    expect(boundRes.shareUrl).toBe("https://share-h5.xbloom.com/?id=HARTMANN");
    expect(boundRes.coffeeBagHint.roaster).toBe("La Cabra");
    expect(boundRes.coffeeBagHint.region).toBe("Boquete");
    expect(boundRes.xbloomProfile?.doseG).toBe(16);
    expect(boundRes.xbloomProfile?.grindStep).toBe(61);
    expect(boundRes.xbloomProfile?.pours).toHaveLength(2);
    expect(boundRes.boundCard?.uid).toBe("E0:04:01:50:AB:CD:EF:12");
    ctrl.dispose();

    // Seam wiring also resolves XID-only share payloads offline via injected nfcVaultLookup
    const seam = createBleHardwareSeam({
      nfcVaultLookup: (query) => lookupXBloomCardByUidOrXid(vault, query),
    });
    const shareHit = seam.nfc.parseSharePayload("xid:ISO156");
    expect(shareHit.ok).toBe(true);
    expect(shareHit.format).toBe("xbloom-vault-uid");
    expect(shareHit.coffeeBagHint.name).toBe("Finca Hartmann");
    seam.dispose();
  });
});

describe("xBloom App Orchestrator (Sprint 11 Hardware Seam)", () => {
  it("coordinates NFC scan, UID vault binding, share/reference import, real-GATT connect/push/start/stop, 3D readout mirroring, and diagnostic report", async () => {
    const persistence = createLocalPersistence({ sandbox: true });
    const workspace = createWorkspaceController(persistence);

    const rxHook: { emit: ((chunk: Uint8Array) => void) | null } = { emit: null };
    let rxAcc = new Uint8Array(0);
    const feedMockPeripheral = (chunk: Uint8Array): void => {
      const next = new Uint8Array(rxAcc.length + chunk.length);
      next.set(rxAcc, 0);
      next.set(chunk, rxAcc.length);
      rxAcc = next;
      if (rxAcc.length >= 9 && rxAcc[0] === 0x58) {
        const len = new DataView(rxAcc.buffer, rxAcc.byteOffset, rxAcc.byteLength).getUint32(5, true);
        if (rxAcc.length >= len) {
          const frame = rxAcc.subarray(0, len);
          const cmd = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint16(3, true);
          rxAcc = rxAcc.slice(len);
          queueMicrotask(() => {
            rxHook.emit?.(buildDeviceNotifyFrame(cmd, new Uint8Array(0), 0xc2));
          });
        }
      }
    };

    const transport: XBloomBleTransport = {
      kind: "mock",
      isSupported: () => true,
      async requestDevice() {
        return { deviceId: "xb-orch-1", name: "XBLOOM STUDIO ORCH" };
      },
      async connectGatt(dev): Promise<XBloomGattLink> {
        let alive = true;
        return {
          deviceId: dev.deviceId,
          name: dev.name,
          isConnected: () => alive,
          discoverServices: async () => makeStandardStudioServices(),
          getCharacteristicProperties: () => ({ writeWithoutResponse: true, write: true }),
          async startNotifications(_s, _c, onBytes) {
            rxHook.emit = onBytes;
          },
          async read() {
            return Uint8Array.from([0x01, 0x02]);
          },
          async write(_s, _c, bytes) {
            feedMockPeripheral(bytes);
            return true;
          },
          async resetConnection() {
            alive = true;
          },
          async disconnect() {
            alive = false;
            rxHook.emit = null;
          },
        };
      },
    };

    const xbloomClient = createXBloomBleClient({ transport, timings: FAST_TIMINGS });
    const makeIsoReader = (): WebNfcReaderLike => {
      let onRead: ((ev: WebNfcReadingEventLike) => void) | null = null;
      return {
        addEventListener(type, fn) {
          if (type === "reading") onRead = fn as (ev: WebNfcReadingEventLike) => void;
        },
        removeEventListener(type) {
          if (type === "reading") onRead = null;
        },
        async scan() {
          queueMicrotask(() => {
            onRead?.({
              serialNumber: "e0:04:01:50:de:ad:be:ef",
              message: { records: [] },
            });
          });
        },
      };
    };
    const nfcCtrl = createXBloomNfcController({ readerFactory: makeIsoReader });

    const stageBridge = createStage3DBridge();
    const mirroredReadouts: Array<Partial<XBloomReadoutTelemetry> | null> = [];
    const stagePort = {
      setXBloomReadout(readout: Partial<XBloomReadoutTelemetry> | null): void {
        mirroredReadouts.push(readout);
        stageBridge.setXBloomReadout(readout);
      },
    };

    const orch = createXBloomOrchestrator({
      xbloom: xbloomClient,
      nfc: nfcCtrl,
      workspace,
      stage3d: stagePort,
    });

    const snapshots: Array<Readonly<XBloomOrchestratorState>> = [];
    const unsub = orch.subscribe((s) => snapshots.push(s));

    // 1. Scan unbound physical ISO-15693 card -> records normalized UID cleanly
    const firstScan = await orch.scanNfcCard();
    expect(firstScan.ok).toBe(false);
    expect(firstScan.format).toBe("iso15693-raw-non-ndef");
    expect(orch.getState().lastScannedUid).toBe("E0:04:01:50:DE:AD:BE:EF");

    // 2. Import built-in reference card by preset id -> activates card & mirrors 3D readout
    const refPreset = BUILTIN_XBLOOM_REFERENCE_CARDS[0]!;
    const importedRef = orch.importCardOrSharePayload(refPreset.id);
    expect(importedRef.card.title).toBe(refPreset.card.title);
    expect(orch.getState().activeCard?.xid).toBe(refPreset.card.xid);
    expect(mirroredReadouts.at(-1)?.grindSize).toBe(
      refPreset.card.useBuiltInGrinder ? refPreset.card.grindSize : null,
    );

    // 3. Bind active card to scanned UID -> persisted in workspace vault & resolves offline on re-scan
    const bound = orch.bindActiveCardToUid(
      "e0:04:01:50:de:ad:be:ef",
      importedRef.card,
      { roaster: "Onyx Coffee Lab", name: "Ethiopia Worka Ref", origin: "Ethiopia" },
      "https://share-h5.xbloom.com/?id=ORCH_REF_1",
    );
    expect(bound.uid).toBe("E0:04:01:50:DE:AD:BE:EF");
    expect(Object.keys(workspace.getXBloomCardVault())).toContain("E0:04:01:50:DE:AD:BE:EF");

    const secondScan = await orch.scanNfcCard();
    expect(secondScan.ok).toBe(true);
    expect(secondScan.format).toBe("xbloom-vault-uid");
    expect(secondScan.coffeeBagHint.roaster).toBe("Onyx Coffee Lab");

    // Vault import lookup by UID also hydrates bag hints
    const fromVaultImport = orch.importCardOrSharePayload("E0:04:01:50:DE:AD:BE:EF");
    expect(fromVaultImport.coffee.roaster).toBe("Onyx Coffee Lab");

    // 4. Connect real-GATT mock -> pushRecipeToMachine -> startMachineBrew -> live scale telemetry -> stop -> disconnect
    const connState = await orch.connectBluetooth();
    expect(connState.connectionState).toBe("connected");
    expect(connState.deviceName).toBe("XBLOOM STUDIO ORCH");

    const { push, start } = await orch.startMachineBrew(importedRef.card);
    expect(push.ok).toBe(true);
    expect(push.armed).toBe(true);
    expect(start.ok).toBe(true);
    expect(start.started).toBe(true);
    expect(orch.getState().machinePhase).toBe(
      importedRef.card.useBuiltInGrinder ? "grinding" : "heating",
    );

    // Emit live scale weight (74.5g) & legacy pouring telemetry (93C, 140g, pour #2)
    const wPay = new Uint8Array(4);
    new DataView(wPay.buffer).setFloat32(0, 74.5, true);
    rxHook.emit?.(buildDeviceNotifyFrame(20501, wPay, 0xc1));
    expect(orch.getState().liveWeightG).toBe(74.5);
    expect(mirroredReadouts.at(-1)?.weightG).toBe(74.5);

    const legBody = Uint8Array.from([0x58, 0x42, 0x41, 0x05, 0x03, 93, 0x05, 0x78, 0x02]);
    const legCrc = crc16Modbus(legBody);
    rxHook.emit?.(Uint8Array.from([...legBody, legCrc[0], legCrc[1]]));
    expect(orch.getState().machinePhase).toBe("pouring");
    expect(orch.getState().liveTempC).toBe(93);
    expect(orch.getState().activePourStep).toBe(2);
    expect(mirroredReadouts.at(-1)?.machineState).toBe("POUR");
    expect(mirroredReadouts.at(-1)?.tempC).toBe(93);
    expect(mirroredReadouts.at(-1)?.pourNumber).toBe(2);

    const stopped = await orch.stopMachineBrew();
    expect(stopped).toBe(true);
    expect(orch.getState().machinePhase).toBe("idle");
    expect(mirroredReadouts.at(-1)?.machineState).toBe("IDLE");

    const diagReport = orch.getDiagnosticReportText();
    expect(diagReport).toContain("BeanTelligence xBloom Hardware Diagnostic Report");
    expect(diagReport).toContain("XBLOOM STUDIO ORCH");
    expect(diagReport).toContain("E0:04:01:50:DE:AD:BE:EF");
    expect(diagReport).toContain("Bound Vault Cards: 1");
    expect(orch.getState().diagnosticLog.length).toBeGreaterThan(3);

    await orch.disconnectBluetooth();
    expect(orch.getState().connectionState).toBe("disconnected");
    expect(snapshots.length).toBeGreaterThan(5);

    unsub();
    orch.dispose();
    stageBridge.dispose();
    nfcCtrl.dispose();
    xbloomClient.dispose();
    workspace.dispose();
  });

  it("handles real BLE Scale & DiFluid R2 GATT frames cleanly and survives NotFoundError/unsupported zero-crash", async () => {
    const origBt = (navigator as Navigator & { bluetooth?: unknown }).bluetooth;
    try {
      // 1. Unsupported environment returns clean ok=false with zero throws
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      const unsupportedSeam = createBleHardwareSeam();
      expect((await unsupportedSeam.connectBleScale()).ok).toBe(false);
      expect((await unsupportedSeam.readBleRefractometer()).ok).toBe(false);
      unsupportedSeam.dispose();

      // 2. Mock Web Bluetooth Decent Scale notifications + Hardware-Verified DiFluid R2 (0xDF 0xDF sum8)
      const makeDfFrame = (func: number, cmd: number, data: number[]): Uint8Array => {
        const body = [0xdf, 0xdf, func, cmd, data.length, ...data];
        const cs = body.reduce((acc, v) => (acc + v) & 0xff, 0);
        return Uint8Array.from([...body, cs]);
      };

      const scaleNotifyRef: { cb: ((ev: Event) => void) | null } = { cb: null };
      const mockScaleChar = {
        uuid: "0000fff4-0000-1000-8000-00805f9b34fb",
        properties: { notify: true },
        value: null as DataView | null,
        addEventListener: (_t: string, cb: (ev: Event) => void) => {
          scaleNotifyRef.cb = cb;
        },
        removeEventListener: () => {
          scaleNotifyRef.cb = null;
        },
        startNotifications: async () => undefined,
        stopNotifications: async () => undefined,
      };

      const r2NotifyRef: { cb: ((ev: Event) => void) | null } = { cb: null };
      const r2WrittenHex: string[] = [];
      let r2Scenario: "normal" | "dry_well" | "zero_check" = "normal";
      const emitR2Frame = (frame: Uint8Array): void => {
        mockR2Char.value = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
        r2NotifyRef.cb?.({ target: mockR2Char } as unknown as Event);
      };
      const mockR2Char = {
        uuid: "0000aa01-0000-1000-8000-00805f9b34fb",
        properties: { notify: true, writeWithoutResponse: true },
        value: null as DataView | null,
        addEventListener: (_t: string, cb: (ev: Event) => void) => {
          r2NotifyRef.cb = cb;
        },
        removeEventListener: () => {
          r2NotifyRef.cb = null;
        },
        startNotifications: async () => undefined,
        stopNotifications: async () => undefined,
        writeValueWithoutResponse: async (data: BufferSource) => {
          const u8 =
            data instanceof Uint8Array
              ? data
              : ArrayBuffer.isView(data)
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : new Uint8Array(data);
          const hex = bytesToHex(u8);
          r2WrittenHex.push(hex);
          // When TriggerSingle [DF DF 03 00 00 C1] arrives, push real R2 notification frames!
          if (hex === "dfdf030000c1") {
            queueMicrotask(() => {
              if (r2Scenario === "dry_well") {
                emitR2Frame(makeDfFrame(0x03, 0xfe, [0x02]));
                return;
              }
              if (r2Scenario === "zero_check") {
                emitR2Frame(makeDfFrame(0x03, 0x00, [0x01, 0x00, 0xf0, 0x00, 0xf0]));
                emitR2Frame(makeDfFrame(0x03, 0x00, [0x02, 0x00, 0x00]));
                return;
              }
              // 1. Temperature packet (pkg=0x01: prism=24.1C, tank=24.1C)
              emitR2Frame(makeDfFrame(0x03, 0x00, [0x01, 0x00, 0xf1, 0x00, 0xf1]));
              // 2. 4-byte Refractive Index nD20 packet (pkg=0x03: u32=133550 -> MUST be ignored!)
              emitR2Frame(makeDfFrame(0x03, 0x00, [0x03, 0x00, 0x02, 0x09, 0xae]));
              // 3. True TDS packet (pkg=0x02: 142 -> 1.42%)
              emitR2Frame(makeDfFrame(0x03, 0x00, [0x02, 0x00, 0x8e]));
            });
          }
        },
      };

      let callCount = 0;
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: {
          requestDevice: async () => {
            callCount += 1;
            if (callCount === 1) {
              return {
                id: "scale-decent-1",
                name: "Decent Scale",
                gatt: {
                  connected: true,
                  connect: async () => ({
                    connected: true,
                    disconnect: () => undefined,
                    getPrimaryServices: async () => [
                      {
                        uuid: "0000fff0-0000-1000-8000-00805f9b34fb",
                        getCharacteristics: async () => [mockScaleChar],
                      },
                    ],
                  }),
                  disconnect: () => undefined,
                },
              };
            }
            return {
              id: "difluid-r2-1",
              name: "R2 Extract",
              gatt: {
                connected: true,
                connect: async () => ({
                  connected: true,
                  disconnect: () => undefined,
                  getPrimaryServices: async () => [
                    {
                      uuid: "000000ff-0000-1000-8000-00805f9b34fb",
                      getCharacteristics: async () => [mockR2Char],
                    },
                  ],
                }),
                disconnect: () => undefined,
              },
            };
          },
        },
      });

      const liveSeam = createBleHardwareSeam({
        timings: { settleMs: 1, notifySettleMs: 1, cmdDelayMs: 1, triggerDelayMs: 1, readTimeoutMs: 500 },
      });
      const readings: Array<{ weightG: number; flowRateGps?: number }> = [];
      liveSeam.onScaleReading((r) => readings.push(r));

      const scaleRes = await liveSeam.connectBleScale();
      expect(scaleRes.ok).toBe(true);
      expect(scaleRes.deviceName).toBe("Decent Scale");

      // Emit Decent Scale 142.5g frame: [0x03, 0xCE, 0x05, 0x91] (1425 / 10 = 142.5g)
      const decentFrame = Uint8Array.from([0x03, 0xce, 0x05, 0x91, 0x00, 0x00, 0x00]);
      mockScaleChar.value = new DataView(decentFrame.buffer);
      scaleNotifyRef.cb?.({ target: mockScaleChar } as unknown as Event);
      expect(readings).toHaveLength(1);
      expect(readings[0]?.weightG).toBeCloseTo(142.5, 1);

      // WebBLE DiFluid R2 sends SetCelsius -> EnableAutoNotify -> TriggerSingle and skips 4-byte RI guard!
      const r2Res = await liveSeam.readBleRefractometer();
      expect(r2WrittenHex).toEqual(["dfdf01000100c0", "dfdf01010101c2", "dfdf030000c1"]);
      expect(r2Res.ok).toBe(true);
      expect(r2Res.tdsPct).toBeCloseTo(1.42, 2);
      expect(r2Res.tempC).toBeCloseTo(24.1, 1);

      // Dry-prism well error frame (func=0x03, cmd=0xFE, errCode=0x02) surfaces friendly message
      r2Scenario = "dry_well";
      const dryRes = await liveSeam.readBleRefractometer();
      expect(dryRes.ok).toBe(false);
      expect(dryRes.message).toContain("prism well is dry");

      // Distilled-water 0.00% zero-check surfaces zeroCheck flag cleanly
      r2Scenario = "zero_check";
      const zeroRes = await liveSeam.readBleRefractometer();
      expect(zeroRes.ok).toBe(false);
      expect(zeroRes.zeroCheck).toBe(true);
      expect(zeroRes.tdsPct).toBe(0);
      expect(zeroRes.message).toContain("zero-check OK");

      await liveSeam.disconnectBleScale();
      liveSeam.dispose();
    } finally {
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: origBt,
      });
    }
  });

  it("BT-185 real UID E6:2C:AA:DC:02:3C:77:E0 recordType:'unknown' sliding-offset binary decode, Partner Roaster XID map, adaptedModel 2->1 cloud retry, and 40501 bi-directional machine-top scan", async () => {
    // 1. Partner Roaster XID Prefix Map works 100% offline
    expect(resolveXBloomRoasterFromXid("VER001")).toBe("Verve Coffee Roasters");
    expect(resolveXBloomRoasterFromXid("SAU012")).toBe("xBloom Partner Pod");
    expect(resolveXBloomRoasterFromXid("ONY999")).toBe("Onyx Coffee Lab");

    // 2. Permissive XBRecipeWriterPlus binary inside recordType: "unknown" with 3-byte TLV prefix,
    // low-bit flags in data[40], and tempByte === 0 ("RT")
    const cardBytes = encodeXBloomCardBytes(
      {
        ...SAMPLE_STUDIO_PROFILE,
        pours: [
          { volumeMl: 50, tempC: "RT", pattern: "spiral", agitation: "after", pauseS: 20, flowRateMls: 3.1 },
          { volumeMl: 190, tempC: 92, pattern: "center", agitation: "none", pauseS: 0, flowRateMls: 3.0 },
        ],
      },
      { xid: "VER001", includeSignature: true },
    );
    // Inject low-bit flags into data[40] & tempByte=0 on pour 0, recompute CRC-8, and prepend 3-byte TLV header
    cardBytes[40] = (cardBytes[40]! & 0xf8) | 0x05;
    cardBytes[42] = 0x00; // tempByte === 0 -> "RT"
    cardBytes[cardBytes.length - 1] = crc8MaximDow(cardBytes.subarray(0, cardBytes.length - 1));
    const tlvWrapped = new Uint8Array(3 + cardBytes.length);
    tlvWrapped.set([0x03, cardBytes.length & 0xff, 0xd1], 0);
    tlvWrapped.set(cardBytes, 3);

    const unknownBinRes = decodeNdefReadingEvent({
      serialNumber: "E6:2C:AA:DC:02:3C:77:E0",
      message: {
        records: [{ recordType: "unknown", data: tlvWrapped }],
      },
    });
    expect(unknownBinRes.ok).toBe(true);
    expect(unknownBinRes.format).toBe("xbloom-card-binary");
    expect(unknownBinRes.checksumValid).toBe(true);
    expect(unknownBinRes.xid).toBe("VER001");
    expect(unknownBinRes.coffeeBagHint.roaster).toBe("Verve Coffee Roasters");
    expect(unknownBinRes.xbloomProfile?.pours[0]?.tempC).toBe("RT");
    expect(unknownBinRes.ndefDebugSummary).toContain("unknown:");
    expect((unknownBinRes.rawHex ?? "").length).toBeGreaterThan(40);

    // 3. 0-byte non-NDEF factory tag with exact PO UID E6:2C:AA:DC:02:3C:77:E0
    const zeroByteRes = decodeNdefReadingEvent({
      serialNumber: "E6:2C:AA:DC:02:3C:77:E0",
      message: {
        records: [{ recordType: "unknown", data: new Uint8Array(0) }],
      },
    });
    expect(zeroByteRes.ok).toBe(false);
    expect(zeroByteRes.format).toBe("iso15693-raw-non-ndef");
    expect(zeroByteRes.uid).toBe("E6:2C:AA:DC:02:3C:77:E0");
    expect(zeroByteRes.ndefDebugSummary).toContain("unknown:0B");

    // 4. fetchXBloomCloudRecipe("VER001") tries adaptedModel=2 first, then retries adaptedModel=1 if empty
    const modelsTried: number[] = [];
    const cloudRes = await fetchXBloomCloudRecipe("VER001", async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as { adaptedModel?: number };
      modelsTried.push(parsedBody.adaptedModel ?? -1);
      if (parsedBody.adaptedModel === 2) {
        return new Response(JSON.stringify({ code: 0 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          recipeVo: {
            theName: "Sermon",
            dose: 15,
            grandWater: 16,
            grinderSize: 56,
            isSetGrinderSize: 1,
            rpm: 90,
            cupType: 2,
            podsVo: { id: "VER001", subtitle: "Blueberry Pie, Cocoa, Sweet" },
            pourList: [{ volume: 240, temperature: 92, flowRate: 3.1, pattern: 2, pausing: 0 }],
          },
        }),
        { status: 200 },
      );
    });
    expect(modelsTried).toEqual([2, 1]);
    expect(cloudRes.ok).toBe(true);
    expect(cloudRes.xid).toBe("VER001");
    expect(cloudRes.coffeeBagHint.roaster).toBe("Verve Coffee Roasters");
    expect(cloudRes.coffeeBagHint.bagNotes).toContain("Blueberry Pie");

    // 5. Orchestrator logs [NFC:hex] AND emits onMachinePodScanned when 40501 arrives over FFE2
    const persistence = createLocalPersistence({ sandbox: true });
    const workspace = createWorkspaceController(persistence);
    const rxHook: { emit: ((chunk: Uint8Array) => void) | null } = { emit: null };
    const transport: XBloomBleTransport = {
      kind: "mock",
      isSupported: () => true,
      async requestDevice() {
        return { deviceId: "xb-pod-1", name: "XBLOOM 67V093" };
      },
      async connectGatt(dev): Promise<XBloomGattLink> {
        return {
          deviceId: dev.deviceId,
          name: dev.name,
          isConnected: () => true,
          discoverServices: async () => makeStandardStudioServices(),
          async startNotifications(_s, _c, onBytes) {
            rxHook.emit = onBytes;
          },
          async read() {
            return new Uint8Array(0);
          },
          async write() {
            return true;
          },
          async resetConnection() {},
          async disconnect() {
            rxHook.emit = null;
          },
        };
      },
    };
    const bleClient = createXBloomBleClient({ transport, timings: FAST_TIMINGS });
    const nfcCtrl = createXBloomNfcController({
      readerFactory: () => {
        let onRead: ((ev: WebNfcReadingEventLike) => void) | null = null;
        return {
          addEventListener(type, fn) {
            if (type === "reading") onRead = fn as (ev: WebNfcReadingEventLike) => void;
          },
          removeEventListener(type) {
            if (type === "reading") onRead = null;
          },
          async scan() {
            queueMicrotask(() => {
              onRead?.({
                serialNumber: "E6:2C:AA:DC:02:3C:77:E0",
                message: { records: [{ recordType: "unknown", data: new Uint8Array(0) }] },
              });
            });
          },
        };
      },
    });
    const orch = createXBloomOrchestrator({
      xbloom: bleClient,
      nfc: nfcCtrl,
      workspace,
      stage3d: { setXBloomReadout: () => undefined },
    });
    const scannedPods: string[] = [];
    orch.onMachinePodScanned((podId) => scannedPods.push(podId));

    await orch.scanNfcCard();
    expect(orch.getState().diagnosticLog.some((l) => l.includes("[NFC:hex]") && l.includes("E6:2C:AA:DC:02:3C:77:E0"))).toBe(true);

    // BT-191: External [3D:gpu] diagnostics surface cleanly in Settings Diagnostics & diagnostic report
    orch.recordExternalDiagnostic(
      "3D:gpu",
      "backend=webgl2 tier=high renderer=PowerVR material=mobile_lit depth=24bit ibl=false beanjaminGlb=true kettleGlb=true pixelProbe=true",
    );
    expect(orch.getState().diagnosticLog.some((l) => l.includes("[3D:gpu]") && l.includes("material=mobile_lit"))).toBe(true);
    expect(orch.getDiagnosticReportText()).toContain("[3D:gpu]");

    await orch.connectBluetooth();
    const enc = new TextEncoder();
    const podPay = new Uint8Array(10);
    podPay.set(enc.encode("SAU012"), 0);
    rxHook.emit?.(buildDeviceNotifyFrame(40501, podPay, 0xc1));
    expect(scannedPods).toEqual(["SAU012"]);
    expect(orch.getState().lastMachineScannedPodId).toBe("SAU012");

    orch.dispose();
    nfcCtrl.dispose();
    bleClient.dispose();
    workspace.dispose();
  });

  it("BT-197: hardens WebBLE resetConnection (zero stopNotifications when wedged + suppressed disconnect), wires Native Capacitor XBloomNative BLE & NFC (NDEF + ISO-15693 NfcV), pads 1-digit UID bytes, and fetches remote APK updates", async () => {
    const capHost = globalThis as { Capacitor?: unknown };
    const prevCap = capHost.Capacitor;
    const navDesc = Object.getOwnPropertyDescriptor(globalThis.navigator, "bluetooth");
    const uaDesc = Object.getOwnPropertyDescriptor(globalThis.navigator, "userAgent");

    try {
      // 1. UID 1-digit byte normalization (Chrome Pixel `5:0B:...` -> `05:0B:...`) + dual-variant vault lookup
      expect(normalizeNfcUidHex("5:0b:aa:dc:02:3c:77:e0")).toBe("05:0B:AA:DC:02:3C:77:E0");
      expect(normalizeNfcUidHex("050baadc023c77e0")).toBe("05:0B:AA:DC:02:3C:77:E0");

      const lookupSeenUids: string[] = [];
      const legacyUnpaddedBound = upsertXBloomBoundCard(
        {},
        {
          uid: "05:0B:AA:DC:02:3C:77:E0",
          card: BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card,
          bag: { roaster: "Verve", name: "Sermon" },
        },
      );
      const paddedHit = decodeNdefReadingEvent(
        { serialNumber: "5:0B:AA:DC:02:3C:77:E0", message: { records: [] } },
        {
          vaultLookup: (q) => {
            if (q.uid) lookupSeenUids.push(q.uid);
            return lookupXBloomCardByUidOrXid(legacyUnpaddedBound, q);
          },
        },
      );
      expect(paddedHit.ok).toBe(true);
      expect(paddedHit.uid).toBe("05:0B:AA:DC:02:3C:77:E0");
      expect(lookupSeenUids).toContain("05:0B:AA:DC:02:3C:77:E0");

      // 2. WebBLE resetConnection NEVER calls stopNotifications when wedged & suppresses spurious disconnect callback
      let stopNotifyCalls = 0;
      let disconnectEventsToClient = 0;
      const devListeners = new Map<string, Set<() => void>>();
      let isServerConnected = true;

      const fakeNotifyChar = {
        uuid: XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
        properties: { notify: true },
        startNotifications: async () => {
          throw new Error("GATT operation timed out after 6000ms");
        },
        stopNotifications: async () => {
          stopNotifyCalls += 1;
          return fakeNotifyChar;
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
      const fakeWriteChar = {
        uuid: XBLOOM_UUID.VENDOR_WRITE_FFE1,
        properties: { writeWithoutResponse: true },
        writeValueWithoutResponse: async () => {
          throw new Error("GATT operation timed out after 5500ms");
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
      const fakeService = {
        uuid: XBLOOM_UUID.PRIMARY_SVC,
        getCharacteristics: async () => [fakeWriteChar, fakeNotifyChar],
        getCharacteristic: async (u: string) =>
          u.includes("ffe2") ? fakeNotifyChar : fakeWriteChar,
      };
      const fakeGattServer = {
        get connected() {
          return isServerConnected;
        },
        connect: async () => {
          isServerConnected = true;
          return fakeGattServer;
        },
        disconnect: () => {
          isServerConnected = false;
          for (const fn of Array.from(devListeners.get("gattserverdisconnected") ?? [])) {
            fn();
          }
        },
        getPrimaryService: async () => fakeService,
      };
      const fakeDevice = {
        id: "pixel-xbloom-67v093",
        name: "XBLOOM 67V093",
        gatt: fakeGattServer,
        addEventListener: (type: string, fn: () => void) => {
          if (!devListeners.has(type)) devListeners.set(type, new Set());
          devListeners.get(type)!.add(fn);
        },
        removeEventListener: (type: string, fn: () => void) => {
          devListeners.get(type)?.delete(fn);
        },
      };

      Object.defineProperty(globalThis.navigator, "userAgent", {
        value: "Mozilla/5.0 (Linux; Android 16; Pixel 11 Pro XL) AppleWebKit/537.36 Chrome/135.0.0.0 Mobile Safari/537.36",
        configurable: true,
      });
      Object.defineProperty(globalThis.navigator, "bluetooth", {
        value: {
          requestDevice: async () => fakeDevice,
        },
        configurable: true,
      });
      expect(isAndroidWebBrowser()).toBe(true);
      expect(isNativeAndroidApk()).toBe(false);

      const webTransport = createWebBluetoothXBloomTransport();
      const link = await webTransport.connectGatt(
        { deviceId: fakeDevice.id, name: fakeDevice.name, raw: fakeDevice },
        () => {
          disconnectEventsToClient += 1;
        },
      );
      await link.discoverServices([XBLOOM_UUID.PRIMARY_SVC]);
      await expect(
        link.startNotifications(XBLOOM_UUID.PRIMARY_SVC, XBLOOM_UUID.VENDOR_NOTIFY_FFE2, () => undefined, {
          timeoutMs: 100,
        }),
      ).rejects.toThrow();
      expect(link.isWedged?.()).toBe(true);
      await link.resetConnection({ settleMs: 10 });
      expect(stopNotifyCalls).toBe(0);
      expect(disconnectEventsToClient).toBe(0);
      await link.disconnect();

      // Android WebBLE 4b/4 handshake timeout surfaces actionable gatt_att_blocked + APK install message
      const androidClient = createXBloomBleClient({
        transport: webTransport,
        timings: {
          ...FAST_TIMINGS,
          resetSettleMs: 10,
          postDiscoverySettleMs: 10,
        },
      });
      await expect(androidClient.connect()).rejects.toThrow(/BeanTelligence Android App \(\.APK\)/i);
      expect(androidClient.getState().lastErrorCode).toBe("gatt_att_blocked");
      expect(androidClient.getState().lastError).toContain("TRANSPORT_LE + MTU 185");
      androidClient.dispose();

      // 3. Native Capacitor Android XBloomNative BLE + NFC + Update Check
      const nativeListeners = new Map<string, Set<(payload: Record<string, unknown>) => void>>();
      const nativeWrites: Array<{ hex: string; waitAck?: boolean }> = [];
      let nfcStartCount = 0;
      let nfcStopCount = 0;

      const emitNative = (eventName: string, payload: Record<string, unknown>): void => {
        for (const fn of Array.from(nativeListeners.get(eventName) ?? [])) {
          fn(payload);
        }
      };

      const otaCalls: Array<{ bundleUrl: string; buildId: string }> = [];
      let otaShouldSucceed = true;
      let nativeNotifyActive = true;
      let nativeScaleTares = 0;

      // Build realistic 40521 machine_info + 8023 status frames emitted DURING plugin.connect()
      const infoPayload = new Uint8Array(55);
      infoPayload.set(new TextEncoder().encode("XB67V09300001"), 0);
      infoPayload.set(new TextEncoder().encode("STUDIO"), 13);
      infoPayload.set(new TextEncoder().encode("V12.0D.500"), 19);
      infoPayload[33] = 1; // waterEnough = true
      infoPayload[37] = 75; // grindSizeCurrent = 75 - 30 = 45
      infoPayload.set([0x11, 0x22, 0x33, 0x44], 51); // pro mode
      const early40521Hex = bytesToHex(buildDeviceNotifyFrame(40521, infoPayload, 0xc1));
      const early8023Hex = bytesToHex(buildDeviceNotifyFrame(8023, new Uint8Array([0x1e, 0, 0, 0]), 0x00));

      const nativePlugin: XBloomNativePluginLike = {
        async connect() {
          // Emit 40521 + 8023 telemetry BEFORE connect() resolves (matching real Kotlin 8100/8022 flow)
          emitNative("xbloomNotify", { hex: early40521Hex });
          emitNative("xbloomNotify", { hex: early8023Hex });
          return {
            ok: true,
            connected: true,
            deviceId: "AA:BB:CC:DD:EE:FF",
            deviceName: "XBLOOM 67V093",
            mtu: 185,
            notifyActive: nativeNotifyActive,
            diagLog: [
              "OS GATT connected devices: none",
              "Connecting GATT via TRANSPORT_LE to XBLOOM 67V093",
              "Negotiated ATT MTU=185",
            ],
          };
        },
        async writeFrame(opts) {
          nativeWrites.push({ hex: opts.hex, waitAck: opts.waitAck });
          const raw = hexToBytes(opts.hex);
          if (raw.length >= 5 && raw[0] === 0x58) {
            const cmdCode = (raw[3]! | (raw[4]! << 8)) >>> 0;
            queueMicrotask(() => {
              emitNative("xbloomNotify", {
                hex: bytesToHex(buildDeviceNotifyFrame(cmdCode, new Uint8Array([0]), 0x00)),
              });
            });
          }
          return { ok: true };
        },
        async disconnect() {
          return { ok: true };
        },
        async startNfcScan() {
          nfcStartCount += 1;
          return { ok: true };
        },
        async stopNfcScan() {
          nfcStopCount += 1;
          return { ok: true };
        },
        async applyOtaUpdate(opts) {
          otaCalls.push({ bundleUrl: opts.bundleUrl, buildId: opts.buildId });
          return otaShouldSucceed
            ? { ok: true, buildId: opts.buildId }
            : { ok: false, error: "Simulated OTA network drop" };
        },
        async readDiFluidR2() {
          return {
            ok: true,
            deviceName: "DiFluid R2 Extract",
            tdsPct: 1.39,
            tempC: 23.8,
            zeroCheck: false,
          };
        },
        async connectScale() {
          return { ok: true, deviceName: "DiFluid Microbalance" };
        },
        async disconnectScale() {
          return { ok: true };
        },
        async tareScale() {
          nativeScaleTares += 1;
          return { ok: true };
        },
        addListener(eventName, listener) {
          if (!nativeListeners.has(eventName)) nativeListeners.set(eventName, new Set());
          nativeListeners.get(eventName)!.add(listener);
          return {
            remove: () => {
              nativeListeners.get(eventName)?.delete(listener);
            },
          };
        },
      };

      capHost.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "android",
        Plugins: { XBloomNative: nativePlugin },
      };

      expect(isNativeAndroidApk()).toBe(true);
      expect(isAndroidWebBrowser()).toBe(false);
      expect(isWebNfcSupported()).toBe(true);

      const nativeBleClient = createXBloomBleClient({ timings: FAST_TIMINGS });
      const connectedSt = await nativeBleClient.connect();
      expect(connectedSt.connected).toBe(true);
      expect(connectedSt.deviceName).toBe("XBLOOM 67V093");
      expect(connectedSt.activeGattLabel).toContain("TRANSPORT_LE");
      expect(connectedSt.notifyMode).toBe("notify");
      // Early 40521 & 8023 telemetry emitted during plugin.connect() MUST be buffered & decoded
      expect(connectedSt.serial).toBe("XB67V09300001");
      expect(connectedSt.fwVersion).toBe("V12.0D.500");
      expect(connectedSt.activity).toBe(0x1e);
      expect(connectedSt.stage).toBe("armed");
      expect(connectedSt.waterOk).toBe(true);
      expect(connectedSt.grindSizeCurrent).toBe(45);
      expect(nativeBleClient.getState().serial).toBe("XB67V09300001");
      expect(nativeBleClient.getState().fwVersion).toBe("V12.0D.500");
      expect(nativeBleClient.getState().activity).toBe(0x1e);
      expect(
        nativeBleClient
          .getBleDiagnosticLog()
          .some((e) => e.message.includes("Negotiated ATT MTU=185")),
      ).toBe(true);

      // Verify notifyActive: false surfaces notifyMode='paced' cleanly
      await nativeBleClient.disconnect();
      nativeNotifyActive = false;
      const pacedSt = await nativeBleClient.connect();
      expect(pacedSt.notifyMode).toBe("paced");
      await nativeBleClient.disconnect();
      nativeNotifyActive = true;
      await nativeBleClient.connect();

      // Native transport sends whole >20B frames un-sliced to Kotlin XBloomBleManager
      const pushRes = await nativeBleClient.pushRecipe(SAMPLE_STUDIO_PROFILE);
      expect(pushRes.ok).toBe(true);
      expect(nativeWrites.some((w) => w.hex.length > 40)).toBe(true);

      // Inbound native xbloomNotify frames (40501 pod XID + live scale weight) flow through handleRxBytes
      const podPayload = new Uint8Array(10);
      podPayload.set(new TextEncoder().encode("VER001"), 0);
      emitNative("xbloomNotify", {
        hex: bytesToHex(buildDeviceNotifyFrame(40501, podPayload, 0xc1)),
      });
      expect(nativeBleClient.getState().lastScannedPodId).toBe("VER001");

      await nativeBleClient.disconnect();
      nativeBleClient.dispose();

      // Native NfcAdapter ISO-15693 rawBlocksHex decoding without window.NDEFReader
      const rawCardHex = bytesToHex(encodeXBloomCardBytes(SAMPLE_STUDIO_PROFILE, { xid: "NFCV9" }));
      const scanPromise = scanXBloomNfcCard();
      await Promise.resolve();
      emitNative("xbloomNfcTag", {
        uid: "5:0B:AA:DC:02:3C:77:E0",
        records: [],
        rawBlocksHex: rawCardHex,
      });
      const nfcvDecoded = await scanPromise;
      expect(nfcStartCount).toBe(1);
      expect(nfcStopCount).toBeGreaterThanOrEqual(1);
      expect(nfcvDecoded.ok).toBe(true);
      expect(nfcvDecoded.uid).toBe("05:0B:AA:DC:02:3C:77:E0");
      expect(nfcvDecoded.xid).toBe("NFCV9");
      expect(nfcvDecoded.ndefDebugSummary).toContain("native-nfcv:");

      // S16: Native Android APK DiFluid R2 & BLE Scale bridge works when navigator.bluetooth is undefined!
      Object.defineProperty(globalThis.navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      const nativeSeam = createBleHardwareSeam();
      expect(nativeSeam.isSupported()).toBe(true);
      const nativeR2 = await nativeSeam.readBleRefractometer();
      expect(nativeR2.ok).toBe(true);
      expect(nativeR2.deviceName).toBe("DiFluid R2 Extract");
      expect(nativeR2.tdsPct).toBeCloseTo(1.39, 2);
      expect(nativeR2.tempC).toBeCloseTo(23.8, 1);
      expect(nativeR2.message).not.toContain("Web Bluetooth is unavailable");

      const nativeScaleWeights: number[] = [];
      nativeSeam.onScaleReading((r) => nativeScaleWeights.push(r.weightG));
      const nativeScaleConn = await nativeSeam.connectBleScale();
      expect(nativeScaleConn.ok).toBe(true);
      expect(nativeScaleConn.deviceName).toBe("DiFluid Microbalance");
      // DiFluid Microbalance 0xDF 0xDF 0x03 0x00 frame: int32 BE 1564 -> 156.4g
      const mbBody = [0xdf, 0xdf, 0x03, 0x00, 0x05, 0x00, 0x00, 0x06, 0x1c, 0x00];
      const mbCs = mbBody.reduce((acc, v) => (acc + v) & 0xff, 0);
      emitNative("bleScaleRaw", { hex: bytesToHex(Uint8Array.from([...mbBody, mbCs])) });
      expect(nativeScaleWeights).toEqual([156.4]);
      await nativeSeam.tareScale();
      expect(nativeScaleTares).toBe(1);
      await nativeSeam.disconnectBleScale();
      nativeSeam.dispose();

      // Native APK updateCheck fetches GitHub Pages version.json & applies 1-tap OTA bundle via bridge.setServerBasePath
      let fetchedUrl = "";
      const upd = await checkForAppUpdate(async (input) => {
        fetchedUrl = String(input);
        return new Response(
          JSON.stringify({ version: "2.3.0", buildId: "20261231999999-newsha", builtAt: "2026-12-31T20:00:00Z" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      });
      expect(fetchedUrl.startsWith("https://mshaffe1111.github.io/BeanTelligence/version.json")).toBe(true);
      expect(upd.status).toBe("update-available");
      expect(upd.otaApplied).toBe(true);
      expect(otaCalls).toHaveLength(1);
      expect(otaCalls[0]!.bundleUrl).toContain("beantelligence-ota-bundle.zip");
      expect(otaCalls[0]!.buildId).toBe("20261231999999-newsha");

      // If OTA extraction fails, falls back cleanly to direct ANDROID_APK_DOWNLOAD_URL
      otaShouldSucceed = false;
      const updFallback = await checkForAppUpdate(async () =>
        new Response(
          JSON.stringify({ version: "2.3.0", buildId: "20261231999999-newsha", builtAt: "2026-12-31T20:00:00Z" }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
      expect(updFallback.status).toBe("update-available");
      expect(updFallback.otaApplied).toBe(false);
      expect(updFallback.apkDownloadUrl).toBe(ANDROID_APK_DOWNLOAD_URL);
    } finally {
      capHost.Capacitor = prevCap;
      if (navDesc) {
        Object.defineProperty(globalThis.navigator, "bluetooth", navDesc);
      } else {
        delete (globalThis.navigator as { bluetooth?: unknown }).bluetooth;
      }
      if (uaDesc) {
        Object.defineProperty(globalThis.navigator, "userAgent", uaDesc);
      }
    }
  });
});
