import type {
  HardwareConnectionState,
  HardwareDeviceDescriptor,
  HardwareDeviceKind,
  HardwareDevicePort,
  HardwareUnsubscribe,
  RefractometerReading,
  ScaleReading,
  SmartBrewerTelemetry,
} from "../../core/contracts.ts";
import {
  createXBloomBleClient,
  getNativeXBloomPlugin,
  isNativeAndroidApk,
} from "./xbloomBle.ts";
import type {
  XBloomBleClient,
  XBloomNativePluginListenerHandle,
} from "./xbloomBle.ts";
import { createXBloomNfcController } from "./xbloomNfc.ts";
import type { XBloomCardVaultLookup, XBloomNfcController } from "./xbloomNfc.ts";

export interface BleScaleConnectResult {
  readonly ok: boolean;
  readonly cancelled?: boolean;
  readonly deviceName: string;
  readonly message: string;
}

export interface BleRefractometerReadResult {
  readonly ok: boolean;
  readonly cancelled?: boolean;
  readonly zeroCheck?: boolean;
  readonly deviceName: string;
  readonly tdsPct: number | null;
  readonly tempC: number | null;
  readonly message: string;
}

export interface BleHardwareTimings {
  readonly settleMs?: number;
  readonly notifySettleMs?: number;
  readonly cmdDelayMs?: number;
  readonly triggerDelayMs?: number;
  readonly readTimeoutMs?: number;
}

export interface BleHardwareSeamOptions {
  readonly nfcVaultLookup?: XBloomCardVaultLookup;
  readonly timings?: BleHardwareTimings;
}

export interface AppHardwarePort extends HardwareDevicePort {
  readonly xbloom: XBloomBleClient;
  readonly nfc: XBloomNfcController;
  connectBleScale(): Promise<BleScaleConnectResult>;
  disconnectBleScale(): Promise<void>;
  readBleRefractometer(): Promise<BleRefractometerReadResult>;
  tareScale(): Promise<void>;
  dispose(): void;
}

const DIFLUID_R2_CLASSIC_SVC = 0x00ff;
const DIFLUID_R2_V3_SVC = "0e140001-0000-1000-8000-00805f9b34fb";

// Hardware-verified DiFluid R2 Extract command frames (Neurobrew / sum8 checksum)
const DIFLUID_R2_CMD_SET_CELSIUS = Uint8Array.from([0xdf, 0xdf, 0x01, 0x00, 0x01, 0x00, 0xc0]);
const DIFLUID_R2_CMD_ENABLE_AUTO_NOTIFY = Uint8Array.from([
  0xdf, 0xdf, 0x01, 0x01, 0x01, 0x01, 0xc2,
]);
const DIFLUID_R2_CMD_TRIGGER_SINGLE = Uint8Array.from([0xdf, 0xdf, 0x03, 0x00, 0x00, 0xc1]);

const SCALE_CMD_DIFLUID_AUTO_STREAM = Uint8Array.from([0xdf, 0xdf, 0x01, 0x01, 0x01, 0x01, 0xc2]);
const SCALE_CMD_DIFLUID_TARE = Uint8Array.from([0xdf, 0xdf, 0x03, 0x01, 0x01, 0x00, 0xc3]);
const SCALE_CMD_DECENT_LED = Uint8Array.from([0x03, 0x0a, 0x01, 0x01, 0x00, 0x01, 0x09]);
const SCALE_CMD_DECENT_TARE = Uint8Array.from([0x03, 0x0f, 0x00, 0x00, 0x00, 0x01, 0x0d]);
const SCALE_CMD_BOOKOO_TARE = Uint8Array.from([0x03, 0x0a, 0x01, 0x00, 0x00, 0x08]);
const SCALE_CMD_FELICITA_TARE = Uint8Array.from([0x54]);

const BLE_SCALE_SERVICES: readonly (number | string)[] = [
  0x00ee, // DiFluid Microbalance scale
  0x00dd, // DiFluid Microbalance alt service
  0x181d, // Bluetooth SIG Weight Scale Service
  0x1820, // Acaia Lunar / Pearl IPSS
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // Acaia Pyxis / Lunar 2021 Transparent UART
  0xfff0, // Decent Scale
  0xffe0, // Bookoo / Felicita / Timemore / Generic UART scale
  0x0ffe, // Bookoo / Eureka / Hiroia scale
];

const BLE_SCALE_NAME_PREFIXES = [
  "DIFLUID",
  "MICROBALANCE",
  "ACAIA",
  "LUNAR",
  "PEARL",
  "PYXIS",
  "DECENT",
  "FELICITA",
  "BOOKOO",
  "TIMEMORE",
  "HIROIA",
  "SKALE",
  "EUREKA",
  "XBLOOM",
] as const;

const BLE_REFRACTOMETER_OPTIONAL_SERVICES: readonly (number | string)[] = [
  DIFLUID_R2_CLASSIC_SVC,
  DIFLUID_R2_V3_SVC,
  0xffe0,
  0x180f,
  0x180a,
];

interface MinimalWebBleCharacteristic {
  uuid: string;
  properties?: {
    notify?: boolean;
    indicate?: boolean;
    read?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  value?: DataView | null;
  startNotifications?: () => Promise<unknown>;
  stopNotifications?: () => Promise<unknown>;
  readValue?: () => Promise<DataView>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
  addEventListener?: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
}

interface MinimalWebBleService {
  uuid: string;
  getCharacteristics: () => Promise<MinimalWebBleCharacteristic[]>;
}

interface MinimalWebBleServer {
  connected: boolean;
  connect: () => Promise<MinimalWebBleServer>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<MinimalWebBleService[]>;
}

interface MinimalWebBleDevice {
  id?: string;
  name?: string;
  gatt?: MinimalWebBleServer;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface MinimalWebBluetooth {
  requestDevice: (options: Record<string, unknown>) => Promise<MinimalWebBleDevice>;
}

type ScaleProtocolFamily = "difluid" | "decent" | "bookoo" | "felicita" | "generic";

type DiFluidR2DecodedEvent =
  | { readonly kind: "temp"; readonly tempC: number }
  | { readonly kind: "tds"; readonly tdsPct: number; readonly tempC?: number }
  | { readonly kind: "zero_check"; readonly tdsPct: 0; readonly message: string }
  | { readonly kind: "error"; readonly errCode: number; readonly message: string };

function delayMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sum8(bytes: Uint8Array, length: number): number {
  let acc = 0;
  for (let i = 0; i < length; i += 1) {
    acc = (acc + bytes[i]!) & 0xff;
  }
  return acc;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const count = Math.floor(clean.length / 2);
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) & 0xff;
  }
  return out;
}

function getWebBluetoothApi(): MinimalWebBluetooth | null {
  const nav = globalThis.navigator as (Navigator & { bluetooth?: MinimalWebBluetooth }) | undefined;
  if (!nav || !nav.bluetooth || typeof nav.bluetooth.requestDevice !== "function") {
    return null;
  }
  return nav.bluetooth;
}

function isBleUserCancelError(err: unknown): boolean {
  if (!err) return false;
  const name = err instanceof Error ? err.name : String((err as { name?: unknown }).name ?? "");
  const message = err instanceof Error ? err.message : String(err);
  return (
    name === "NotFoundError" ||
    name === "AbortError" ||
    /user cancelled|cancelled the requestdevice|no device selected/i.test(message)
  );
}

async function writeBleCharacteristic(
  ch: MinimalWebBleCharacteristic,
  payload: Uint8Array,
): Promise<void> {
  const copy = new Uint8Array(payload.byteLength);
  copy.set(payload);
  if (ch.properties?.writeWithoutResponse && typeof ch.writeValueWithoutResponse === "function") {
    await ch.writeValueWithoutResponse(copy);
    return;
  }
  if (typeof ch.writeValueWithResponse === "function") {
    await ch.writeValueWithResponse(copy);
    return;
  }
  if (typeof ch.writeValue === "function") {
    await ch.writeValue(copy);
    return;
  }
  if (typeof ch.writeValueWithoutResponse === "function") {
    await ch.writeValueWithoutResponse(copy);
  }
}

/**
 * Hardware-verified coffee scale GATT decoder:
 * - DiFluid Microbalance (`0x00EE` / `0xDF 0xDF 0x03 0x00`, signed int32 BE / 10g)
 * - Decent Scale (`0x03 0xCE` or `0x03 0xCA`, signed int16 BE / 10g)
 * - Bookoo / Timemore (`0x03 0x0B`, signed 24-bit weight / 100g)
 * - ASCII/UTF-8 weight payloads (e.g. Felicita / UART `" 124.3 g"`)
 * - Bluetooth SIG `0x2A9D` Weight Measurement (flags + uint16 LE * 5g)
 */
function parseBleScaleWeightBytes(bytes: Uint8Array): number | null {
  if (bytes.length < 2) return null;

  // DiFluid Microbalance: [0xDF, 0xDF, 0x03, 0x00, dataLen>=5, w3, w2, w1, w0, ..., sum8]
  if (
    bytes.length >= 10 &&
    bytes[0] === 0xdf &&
    bytes[1] === 0xdf &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x00 &&
    bytes[4]! >= 5
  ) {
    const dataLen = bytes[4]!;
    if (bytes.length >= 6 + dataLen && sum8(bytes, 5 + dataLen) === bytes[5 + dataLen]) {
      const signed32 =
        ((bytes[5]! << 24) | (bytes[6]! << 16) | (bytes[7]! << 8) | bytes[8]!) | 0;
      const grams = Math.round(signed32) / 10;
      if (Number.isFinite(grams) && Math.abs(grams) <= 5000) {
        return grams;
      }
    }
  }

  // Decent Scale frame: [0x03, 0xCE|0xCA, hi, lo, ...] (0.1 g signed BE)
  if (bytes.length >= 4 && bytes[0] === 0x03 && (bytes[1] === 0xce || bytes[1] === 0xca)) {
    const raw = (bytes[2]! << 8) | bytes[3]!;
    const signed = raw >= 0x8000 ? raw - 0x10000 : raw;
    return Math.round(signed) / 10;
  }

  // Bookoo Themis Mini: [0x03, 0x0B, ..., sign@6, b7, b8, b9] (0.01 g)
  if (bytes.length >= 10 && bytes[0] === 0x03 && bytes[1] === 0x0b) {
    const mag = (bytes[7]! << 16) | (bytes[8]! << 8) | bytes[9]!;
    const sign = bytes[6] === 0x2d ? -1 : 1;
    return Math.round((sign * mag) / 10) / 10;
  }

  // ASCII numeric weight string (e.g. Felicita "+ 00142.3g")
  let printable = true;
  for (let i = 0; i < Math.min(bytes.length, 16); i += 1) {
    const b = bytes[i]!;
    if (b !== 0x0a && b !== 0x0d && (b < 0x20 || b > 0x7e)) {
      printable = false;
      break;
    }
  }
  if (printable) {
    const text = new TextDecoder().decode(bytes);
    const match = text.match(/([+-]?\s*\d+(?:\.\d+)?)/);
    if (match) {
      const parsed = Number.parseFloat(match[1]!.replace(/\s+/g, ""));
      if (Number.isFinite(parsed) && Math.abs(parsed) <= 5000) {
        return Math.round(parsed * 10) / 10;
      }
    }
  }

  // Bluetooth SIG 0x2A9D Weight Measurement (SI: uint16 LE * 5 g resolution -> grams)
  if (bytes.length >= 3 && (bytes[0]! & 0x01) === 0) {
    const raw = bytes[1]! | (bytes[2]! << 8);
    if (raw > 0 && raw < 60000) {
      return Math.round(raw * 5 * 10) / 10;
    }
  }
  return null;
}

/**
 * Exact hardware-verified DiFluid R2 Extract (`0xDF 0xDF`) stream decoder:
 * - Verifies `sum8(frame, 5 + dataLen) === frame[5 + dataLen]`
 * - Handles `func=0x03 cmd=0xFE` dry-prism / temperature-range errors
 * - Handles `func=0x03 pkg=0x01` prism & tank temperature sub-packets
 * - Handles `func=0x03 pkg=0x02|0x03|0x04` TDS% packets with 4-byte Refractive Index `nD20` guard
 * - Handles `0.00%` distilled water zero-check explicitly
 * - Falls back to plain ASCII `"TDS:1.38,T:24.1"` if no `0xDF 0xDF` sync header is present
 */
function decodeDiFluidR2Stream(
  buffer: Uint8Array,
): { readonly events: readonly DiFluidR2DecodedEvent[]; readonly remaining: Uint8Array } {
  const events: DiFluidR2DecodedEvent[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    let syncIdx = -1;
    for (let i = offset; i < buffer.length - 1; i += 1) {
      if (buffer[i] === 0xdf && buffer[i + 1] === 0xdf) {
        syncIdx = i;
        break;
      }
    }

    if (syncIdx < 0) {
      // No 0xDF 0xDF header in remaining buffer: check ASCII fallback once
      const slice = buffer.subarray(offset);
      const text = new TextDecoder().decode(slice);
      const tdsMatch = text.match(/tds\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
      if (tdsMatch) {
        const tdsPct = Number.parseFloat(tdsMatch[1]!);
        const tempMatch = text.match(/t(?:emp)?\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
        const tempC = tempMatch ? Number.parseFloat(tempMatch[1]!) : undefined;
        if (Number.isFinite(tdsPct) && tdsPct > 0 && tdsPct <= 35) {
          events.push({
            kind: "tds",
            tdsPct: Number(tdsPct.toFixed(2)),
            ...(tempC !== undefined && Number.isFinite(tempC)
              ? { tempC: Number(tempC.toFixed(1)) }
              : {}),
          });
          return { events, remaining: new Uint8Array(0) };
        }
      }
      // Keep trailing single 0xDF byte in case next chunk starts with 0xDF
      if (buffer[buffer.length - 1] === 0xdf) {
        return { events, remaining: buffer.slice(buffer.length - 1) };
      }
      return { events, remaining: new Uint8Array(0) };
    }

    if (buffer.length - syncIdx < 6) {
      return { events, remaining: buffer.slice(syncIdx) };
    }

    const func = buffer[syncIdx + 2]!;
    const cmd = buffer[syncIdx + 3]!;
    const dataLen = buffer[syncIdx + 4]!;
    const frameLen = 6 + dataLen;
    if (buffer.length - syncIdx < frameLen) {
      return { events, remaining: buffer.slice(syncIdx) };
    }

    const frame = buffer.subarray(syncIdx, syncIdx + frameLen);
    if (sum8(frame, 5 + dataLen) !== frame[5 + dataLen]) {
      // Checksum mismatch: advance past first sync byte and continue resyncing
      offset = syncIdx + 1;
      continue;
    }

    offset = syncIdx + frameLen;

    if (func === 0x03 && cmd === 0xfe && dataLen >= 1) {
      const errCode =
        dataLen >= 2 && (frame[5] === 0x00 || frame[5] === 0xfe) ? frame[6]! : frame[5]!;
      let message = `DiFluid R2 reported sensor error (0x${errCode.toString(16).padStart(2, "0")}). Clean prism and retry.`;
      if (errCode === 0x01) {
        message =
          "DiFluid R2 sample temperature is out of range. Let the coffee cool slightly and tap Read DiFluid R2 again.";
      } else if (errCode === 0x02 || errCode === 0x03) {
        message =
          "DiFluid R2 prism well is dry — place a cooled coffee sample drop in the dish and tap Read DiFluid R2 again.";
      }
      events.push({ kind: "error", errCode, message });
      continue;
    }

    if (func === 0x03 && dataLen >= 3) {
      const pkg = frame[5]!;
      if (pkg === 0x01) {
        if (dataLen >= 5) {
          const prismRaw = (frame[6]! << 8) | frame[7]!;
          const tankRaw = (frame[8]! << 8) | frame[9]!;
          const tempC =
            tankRaw === 0 && prismRaw > 0 ? prismRaw / 10 : (prismRaw + tankRaw) / 20;
          if (Number.isFinite(tempC) && tempC >= 0 && tempC <= 100) {
            events.push({ kind: "temp", tempC: Number(tempC.toFixed(1)) });
          }
        } else {
          const singleRaw = (frame[6]! << 8) | frame[7]!;
          if (singleRaw <= 1000) {
            events.push({ kind: "temp", tempC: Number((singleRaw / 10).toFixed(1)) });
          }
        }
        continue;
      }

      if (pkg === 0x02 || pkg === 0x03 || pkg === 0x04) {
        // 4-Byte Refractive Index nD20 Guard: skip RI sub-packets so we await real TDS%
        if ((pkg === 0x03 || pkg === 0x04) && (dataLen === 5 || dataLen === 6) && frame.length >= 10) {
          const u32 =
            (((frame[6]! << 24) >>> 0) +
              (frame[7]! << 16) +
              (frame[8]! << 8) +
              frame[9]!) >>>
            0;
          if (
            (u32 >= 133000 && u32 <= 155000) ||
            (u32 >= 1330000 && u32 <= 1550000)
          ) {
            continue;
          }
        }

        const tdsRaw = (frame[6]! << 8) | frame[7]!;
        if (tdsRaw === 0) {
          events.push({
            kind: "zero_check",
            tdsPct: 0,
            message:
              "DiFluid R2 read 0.00% TDS (distilled water zero-check OK). Place a coffee drop to measure brew TDS.",
          });
        } else if (tdsRaw > 0 && tdsRaw <= 3500) {
          events.push({
            kind: "tds",
            tdsPct: Number((tdsRaw / 100).toFixed(2)),
          });
        }
      }
    }
  }

  return { events, remaining: new Uint8Array(0) };
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length === 0) return b.slice();
  if (b.length === 0) return a;
  const merged = new Uint8Array(a.length + b.length);
  merged.set(a, 0);
  merged.set(b, a.length);
  return merged;
}

interface ActiveR2WebSession {
  readonly device: MinimalWebBleDevice;
  readonly deviceName: string;
  readonly notifyChar: MinimalWebBleCharacteristic;
  readonly writeChar: MinimalWebBleCharacteristic;
  readonly cleanup: () => void;
  setNotificationSink(cb: ((bytes: Uint8Array) => void) | null): void;
}

export function createBleHardwareSeam(options?: BleHardwareSeamOptions): AppHardwarePort {
  const xbloom = createXBloomBleClient();
  const nfc = createXBloomNfcController({ vaultLookup: options?.nfcVaultLookup });

  const settleMs = options?.timings?.settleMs ?? 300;
  const notifySettleMs = options?.timings?.notifySettleMs ?? 200;
  const cmdDelayMs = options?.timings?.cmdDelayMs ?? 120;
  const triggerDelayMs = options?.timings?.triggerDelayMs ?? 150;
  const readTimeoutMs = options?.timings?.readTimeoutMs ?? 7500;

  let connectionState: HardwareConnectionState = "disconnected";
  const connected: HardwareDeviceDescriptor[] = [];

  let activeScaleDevice: MinimalWebBleDevice | null = null;
  let activeScaleWriteChar: MinimalWebBleCharacteristic | null = null;
  let activeScaleProtocol: ScaleProtocolFamily = "generic";
  let activeScaleCleanup: (() => void) | null = null;
  let activeNativeScaleConnected = false;
  const nativeScaleHandles: XBloomNativePluginListenerHandle[] = [];
  let lastScaleWeightSample: { ts: number; g: number } | null = null;

  let activeR2Session: ActiveR2WebSession | null = null;

  const scaleListeners = new Set<(reading: ScaleReading) => void>();
  const refractometerListeners = new Set<(reading: RefractometerReading) => void>();
  const brewerListeners = new Set<(telemetry: SmartBrewerTelemetry) => void>();
  const connectionListeners = new Set<
    (state: HardwareConnectionState, device?: HardwareDeviceDescriptor, error?: string) => void
  >();

  const notifyConnection = (
    state: HardwareConnectionState,
    device?: HardwareDeviceDescriptor,
    error?: string,
  ): void => {
    connectionState = state;
    for (const cb of connectionListeners) {
      cb(state, device, error);
    }
  };

  const emitScaleWeight = (weightG: number): void => {
    const now = Date.now();
    let flowRateGps: number | undefined;
    if (lastScaleWeightSample && now > lastScaleWeightSample.ts + 60) {
      const dtS = (now - lastScaleWeightSample.ts) / 1000;
      const rawFlow = (weightG - lastScaleWeightSample.g) / dtS;
      flowRateGps = Math.max(0, Math.min(25, Math.round(rawFlow * 10) / 10));
    }
    lastScaleWeightSample = { ts: now, g: weightG };
    for (const cb of scaleListeners) {
      cb({ timestampMs: now, weightG, flowRateGps });
    }
  };

  const syncXBloomDescriptor = (): HardwareDeviceDescriptor | undefined => {
    const xb = xbloom.getState();
    const existingIdx = connected.findIndex((d) => d.kind === "smart_brewer");
    if (xb.connected) {
      const desc: HardwareDeviceDescriptor = {
        id: xb.deviceId || "xbloom",
        name: xb.deviceName || "xBloom",
        brand: "xBloom",
        kind: "smart_brewer",
        transport: "web-bluetooth",
        lastConnectedAt: new Date().toISOString(),
      };
      if (existingIdx >= 0) connected[existingIdx] = desc;
      else connected.push(desc);
      return desc;
    }
    if (existingIdx >= 0) {
      const [removed] = connected.splice(existingIdx, 1);
      return removed;
    }
    return undefined;
  };

  const unsubXBloomState = xbloom.subscribe((xb) => {
    const desc = syncXBloomDescriptor();
    const nextConn: HardwareConnectionState = xb.connected
      ? "connected"
      : xb.connecting
        ? "connecting"
        : xb.lastError
          ? "error"
          : "disconnected";
    if (nextConn !== connectionState) {
      notifyConnection(nextConn, desc, xb.lastError || undefined);
    }
  });

  const unsubXBloomTelemetry = xbloom.onTelemetry((frame) => {
    const now = Date.now();
    if (frame.weightG !== null) {
      for (const cb of scaleListeners) {
        cb({ timestampMs: now, weightG: frame.weightG });
      }
    }
    if (frame.stage || frame.waterMl !== null || frame.tempC !== null) {
      for (const cb of brewerListeners) {
        cb({
          timestampMs: now,
          state: frame.stage ?? xbloom.getState().stage,
          waterTempC: frame.tempC ?? undefined,
          dispensedG: frame.waterMl ?? undefined,
        });
      }
    }
  });

  const cleanupNativeScaleListeners = async (): Promise<void> => {
    while (nativeScaleHandles.length > 0) {
      const h = nativeScaleHandles.pop();
      try {
        await h?.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  const cleanupScaleConnection = (): void => {
    activeScaleCleanup?.();
    activeScaleCleanup = null;
    if (activeScaleDevice?.gatt?.connected) {
      try {
        activeScaleDevice.gatt.disconnect();
      } catch {
        // Ignore disconnect error on already-closed GATT link
      }
    }
    activeScaleDevice = null;
    activeScaleWriteChar = null;
    activeScaleProtocol = "generic";
    activeNativeScaleConnected = false;
    void cleanupNativeScaleListeners();
    lastScaleWeightSample = null;
    const scaleIdx = connected.findIndex((d) => d.kind === "scale");
    if (scaleIdx >= 0) {
      const [removed] = connected.splice(scaleIdx, 1);
      notifyConnection(connected.length > 0 ? "connected" : "disconnected", removed);
    }
  };

  const cleanupR2Session = (): void => {
    if (!activeR2Session) return;
    const sess = activeR2Session;
    activeR2Session = null;
    sess.setNotificationSink(null);
    sess.cleanup();
    if (sess.device.gatt?.connected) {
      try {
        sess.device.gatt.disconnect();
      } catch {
        // Ignore disconnect cleanup error
      }
    }
  };

  const ensureWebR2Session = async (
    bt: MinimalWebBluetooth,
  ): Promise<{ session: ActiveR2WebSession; freshlyPaired: boolean }> => {
    if (activeR2Session && activeR2Session.device.gatt?.connected) {
      return { session: activeR2Session, freshlyPaired: false };
    }
    cleanupR2Session();

    const device = await bt.requestDevice({
      filters: [
        { services: [DIFLUID_R2_CLASSIC_SVC] },
        { services: [DIFLUID_R2_V3_SVC] },
        { namePrefix: "R2" },
        { namePrefix: "DiFluid" },
      ],
      optionalServices: [...BLE_REFRACTOMETER_OPTIONAL_SERVICES],
    });
    const deviceName = device.name || "DiFluid R2";
    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error(`${deviceName} did not expose a GATT server.`);
    }
    await delayMs(settleMs);

    const services = await server.getPrimaryServices();
    let notifyChar: MinimalWebBleCharacteristic | null = null;
    let writeChar: MinimalWebBleCharacteristic | null = null;

    for (const svc of services) {
      const su = svc.uuid.toLowerCase();
      const isR2Svc =
        su.startsWith("000000ff-") ||
        su === DIFLUID_R2_V3_SVC ||
        su.startsWith("0000ffe0-");
      if (!isR2Svc) continue;

      const chars = await svc.getCharacteristics();
      for (const ch of chars) {
        const cu = ch.uuid.toLowerCase();
        if (cu.startsWith("0000aa01-") || cu === "0e140002-0000-1000-8000-00805f9b34fb") {
          notifyChar = ch;
          if (!writeChar && (ch.properties?.write || ch.properties?.writeWithoutResponse)) {
            writeChar = ch;
          }
        } else if (cu.startsWith("0000aa02-") || cu === "0e140003-0000-1000-8000-00805f9b34fb") {
          writeChar = ch;
        }
      }
      if (!notifyChar) {
        notifyChar =
          chars.find((c) => c.properties?.notify || c.properties?.indicate) ?? null;
      }
      if (!writeChar) {
        writeChar =
          chars.find((c) => c.properties?.writeWithoutResponse || c.properties?.write) ??
          notifyChar;
      }
      if (notifyChar && writeChar) break;
    }

    if (!notifyChar || !writeChar) {
      try {
        device.gatt?.disconnect();
      } catch {
        // Ignore cleanup failure
      }
      throw new Error(
        `${deviceName} did not expose DiFluid R2 GATT characteristics (0xAA01/0xAA02 or V3 0e140002/03).`,
      );
    }

    let currentSink: ((bytes: Uint8Array) => void) | null = null;
    const onNotify = (ev: Event): void => {
      if (!currentSink) return;
      const target = ev.target as MinimalWebBleCharacteristic | null;
      const dv = target?.value ?? notifyChar!.value;
      if (!dv) return;
      currentSink(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
    };
    const onDisconnected = (): void => {
      if (activeR2Session?.device === device) {
        activeR2Session = null;
      }
    };

    notifyChar.addEventListener?.("characteristicvaluechanged", onNotify);
    device.addEventListener?.("gattserverdisconnected", onDisconnected);
    await notifyChar.startNotifications?.();
    await delayMs(notifySettleMs);

    const sess: ActiveR2WebSession = {
      device,
      deviceName,
      notifyChar,
      writeChar,
      setNotificationSink(cb) {
        currentSink = cb;
      },
      cleanup() {
        notifyChar?.removeEventListener?.("characteristicvaluechanged", onNotify);
        device.removeEventListener?.("gattserverdisconnected", onDisconnected);
        void notifyChar?.stopNotifications?.().catch(() => undefined);
      },
    };
    activeR2Session = sess;
    return { session: sess, freshlyPaired: true };
  };

  return {
    xbloom,
    nfc,
    isSupported(): boolean {
      return (
        xbloom.isSupported() ||
        getNativeXBloomPlugin() !== null ||
        getWebBluetoothApi() !== null
      );
    },
    async connectBleScale(): Promise<BleScaleConnectResult> {
      // 1. Native Android Capacitor APK bridge (TRANSPORT_LE) — zero "use Chrome/Edge" error!
      const nativePlugin = getNativeXBloomPlugin();
      if (isNativeAndroidApk() && nativePlugin && typeof nativePlugin.connectScale === "function") {
        try {
          cleanupScaleConnection();
          const rawHandle = await Promise.resolve(
            nativePlugin.addListener("bleScaleRaw", (payload) => {
              const hex = typeof payload?.hex === "string" ? payload.hex : "";
              if (!hex) return;
              const weightG = parseBleScaleWeightBytes(hexToBytes(hex));
              if (weightG !== null) emitScaleWeight(weightG);
            }),
          );
          nativeScaleHandles.push(rawHandle);

          const stateHandle = await Promise.resolve(
            nativePlugin.addListener("bleScaleState", (payload) => {
              const st = String(payload?.state ?? "").toUpperCase();
              if (st === "DISCONNECTED" || st === "ERROR") {
                cleanupScaleConnection();
              }
            }),
          );
          nativeScaleHandles.push(stateHandle);

          const res = await nativePlugin.connectScale({ timeoutMs: 10_000 });
          if (!res || res.ok === false) {
            await cleanupNativeScaleListeners();
            return {
              ok: false,
              deviceName: res?.deviceName || "",
              message:
                res?.error ||
                "No Bluetooth coffee scale found nearby. Turn on your scale (DiFluid Microbalance, Bookoo, Decent, Felicita, Acaia, Timemore) and retry.",
            };
          }

          activeNativeScaleConnected = true;
          const deviceName = res.deviceName || "BLE Coffee Scale";
          const desc: HardwareDeviceDescriptor = {
            id: `native-scale-${Date.now()}`,
            name: deviceName,
            brand: deviceName.split(/\s+/)[0] || "BLE Scale",
            kind: "scale",
            transport: "web-bluetooth",
            lastConnectedAt: new Date().toISOString(),
          };
          connected.push(desc);
          notifyConnection("connected", desc);
          return {
            ok: true,
            deviceName,
            message: `Connected to ${deviceName} via Android Bluetooth LE.`,
          };
        } catch (err) {
          await cleanupNativeScaleListeners();
          const msg = err instanceof Error ? err.message : String(err);
          return {
            ok: false,
            deviceName: "",
            message: `Could not connect Android BLE scale: ${msg}`,
          };
        }
      }

      // 2. Web Bluetooth (Chrome / Edge on Desktop or Android Browser)
      const bt = getWebBluetoothApi();
      if (!bt) {
        return {
          ok: false,
          deviceName: "",
          message:
            "Web Bluetooth is unavailable in this browser. Use Chrome/Edge or the BeanTelligence Android APK, or toggle Bench Scale (Dry-Run).",
        };
      }
      try {
        const device = await bt.requestDevice({
          filters: [
            ...BLE_SCALE_SERVICES.map((svc) => ({ services: [svc] })),
            ...BLE_SCALE_NAME_PREFIXES.map((prefix) => ({ namePrefix: prefix })),
          ],
          optionalServices: [...BLE_SCALE_SERVICES],
        });
        cleanupScaleConnection();
        const server = await device.gatt?.connect();
        if (!server) {
          return {
            ok: false,
            deviceName: device.name || "Bluetooth Scale",
            message: "Selected scale did not expose a GATT server.",
          };
        }

        activeScaleDevice = device;
        const deviceName = device.name || "BLE Coffee Scale";
        const desc: HardwareDeviceDescriptor = {
          id: device.id || `scale-${Date.now()}`,
          name: deviceName,
          brand: deviceName.split(/\s+/)[0] || "BLE Scale",
          kind: "scale",
          transport: "web-bluetooth",
          lastConnectedAt: new Date().toISOString(),
        };
        connected.push(desc);

        const cleanups: Array<() => void> = [];
        const onDisconnected = (): void => {
          cleanupScaleConnection();
        };
        device.addEventListener?.("gattserverdisconnected", onDisconnected);
        cleanups.push(() => device.removeEventListener?.("gattserverdisconnected", onDisconnected));

        try {
          const services = await server.getPrimaryServices();
          for (const svc of services) {
            const su = svc.uuid.toLowerCase();
            if (su.startsWith("000000ee-") || su.startsWith("000000dd-")) {
              activeScaleProtocol = "difluid";
            } else if (su.startsWith("0000fff0-")) {
              activeScaleProtocol = "decent";
            } else if (su.startsWith("00000ffe-")) {
              activeScaleProtocol = "bookoo";
            } else if (su.startsWith("0000ffe0-") && activeScaleProtocol === "generic") {
              activeScaleProtocol = "felicita";
            }

            const chars = await svc.getCharacteristics();
            for (const ch of chars) {
              if (
                !activeScaleWriteChar &&
                (ch.properties?.writeWithoutResponse || ch.properties?.write)
              ) {
                activeScaleWriteChar = ch;
              }
              if (!ch.properties?.notify && !ch.properties?.indicate) continue;
              const onValue = (ev: Event): void => {
                const target = ev.target as MinimalWebBleCharacteristic | null;
                const dv = target?.value ?? ch.value;
                if (!dv) return;
                const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
                const weightG = parseBleScaleWeightBytes(bytes);
                if (weightG !== null) emitScaleWeight(weightG);
              };
              ch.addEventListener?.("characteristicvaluechanged", onValue);
              try {
                await ch.startNotifications?.();
                cleanups.push(() => {
                  ch.removeEventListener?.("characteristicvaluechanged", onValue);
                  void ch.stopNotifications?.().catch(() => undefined);
                });
              } catch {
                ch.removeEventListener?.("characteristicvaluechanged", onValue);
              }
            }
          }

          if (activeScaleWriteChar) {
            if (activeScaleProtocol === "difluid") {
              await writeBleCharacteristic(activeScaleWriteChar, SCALE_CMD_DIFLUID_AUTO_STREAM).catch(
                () => undefined,
              );
            } else if (activeScaleProtocol === "decent") {
              await writeBleCharacteristic(activeScaleWriteChar, SCALE_CMD_DECENT_LED).catch(
                () => undefined,
              );
            }
          }
        } catch {
          // Some scales expose limited GATT characteristics; connection remains valid for status
        }

        activeScaleCleanup = () => {
          for (const fn of cleanups) fn();
        };
        notifyConnection("connected", desc);
        return {
          ok: true,
          deviceName,
          message: `Connected to ${deviceName} via Web Bluetooth.`,
        };
      } catch (err) {
        if (isBleUserCancelError(err)) {
          return {
            ok: false,
            cancelled: true,
            deviceName: "",
            message: "Scale Bluetooth pairing cancelled. No scale was selected.",
          };
        }
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          deviceName: "",
          message: `Could not connect BLE scale: ${msg}`,
        };
      }
    },
    async disconnectBleScale(): Promise<void> {
      const wasNative = activeNativeScaleConnected;
      cleanupScaleConnection();
      if (wasNative) {
        const nativePlugin = getNativeXBloomPlugin();
        await nativePlugin?.disconnectScale?.().catch(() => undefined);
      }
    },
    async readBleRefractometer(): Promise<BleRefractometerReadResult> {
      // 1. Native Android Capacitor APK bridge (TRANSPORT_LE + MTU 185) — works directly in APK!
      const nativePlugin = getNativeXBloomPlugin();
      if (
        isNativeAndroidApk() &&
        nativePlugin &&
        typeof nativePlugin.readDiFluidR2 === "function"
      ) {
        try {
          const res = await nativePlugin.readDiFluidR2({ timeoutMs: 12_000 });
          const deviceName = res?.deviceName || "DiFluid R2";
          if (res?.zeroCheck || res?.tdsPct === 0) {
            return {
              ok: false,
              zeroCheck: true,
              deviceName,
              tdsPct: 0,
              tempC: typeof res?.tempC === "number" ? res.tempC : null,
              message:
                res?.error ||
                "DiFluid R2 read 0.00% TDS (distilled water zero-check OK). Place a coffee drop to measure brew TDS.",
            };
          }
          if (
            !res ||
            res.ok === false ||
            typeof res.tdsPct !== "number" ||
            !Number.isFinite(res.tdsPct) ||
            res.tdsPct <= 0
          ) {
            return {
              ok: false,
              deviceName,
              tdsPct: null,
              tempC: typeof res?.tempC === "number" ? res.tempC : null,
              message:
                res?.error ||
                "Could not read DiFluid R2 over Android Bluetooth. Turn on your DiFluid R2, add a cooled coffee drop, and tap Read DiFluid R2 again.",
            };
          }
          const tdsPct = Number(res.tdsPct.toFixed(2));
          const tempC =
            typeof res.tempC === "number" && Number.isFinite(res.tempC)
              ? Number(res.tempC.toFixed(1))
              : 24.0;
          const reading: RefractometerReading = {
            timestampMs: Date.now(),
            tdsPct,
            tempC,
          };
          for (const cb of refractometerListeners) {
            cb(reading);
          }
          return {
            ok: true,
            deviceName,
            tdsPct,
            tempC,
            message: `${deviceName} measured ${tdsPct.toFixed(2)}% TDS @ ${tempC.toFixed(1)}°C (Android BLE).`,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            ok: false,
            deviceName: "DiFluid R2",
            tdsPct: null,
            tempC: null,
            message: `DiFluid R2 Android Bluetooth read failed: ${msg}`,
          };
        }
      }

      // 2. Web Bluetooth (Chrome / Edge on Desktop or Android Browser)
      const bt = getWebBluetoothApi();
      if (!bt) {
        return {
          ok: false,
          deviceName: "",
          tdsPct: null,
          tempC: null,
          message:
            "Web Bluetooth is unavailable in this browser for DiFluid R2. Use Chrome/Edge, the BeanTelligence Android APK, or click Sample R2 (Dry-Run).",
        };
      }

      try {
        const { session: r2Sess, freshlyPaired } = await ensureWebR2Session(bt);
        let latestTempC: number | null = null;
        let rxBuf: Uint8Array = new Uint8Array(0);

        const outcome = await new Promise<
          | { readonly kind: "ok"; readonly tdsPct: number; readonly tempC: number }
          | { readonly kind: "zero_check"; readonly tempC: number | null; readonly message: string }
          | { readonly kind: "error"; readonly message: string }
          | { readonly kind: "timeout" }
        >((resolve) => {
          let settled = false;
          const finish = (
            val:
              | { readonly kind: "ok"; readonly tdsPct: number; readonly tempC: number }
              | {
                  readonly kind: "zero_check";
                  readonly tempC: number | null;
                  readonly message: string;
                }
              | { readonly kind: "error"; readonly message: string }
              | { readonly kind: "timeout" },
          ): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            r2Sess.setNotificationSink(null);
            resolve(val);
          };

          const timer = setTimeout(() => finish({ kind: "timeout" }), readTimeoutMs);

          r2Sess.setNotificationSink((chunk) => {
            rxBuf = concatBytes(rxBuf, chunk);
            const decoded = decodeDiFluidR2Stream(rxBuf);
            rxBuf = decoded.remaining;
            for (const ev of decoded.events) {
              if (ev.kind === "temp") {
                latestTempC = ev.tempC;
              } else if (ev.kind === "error") {
                finish({ kind: "error", message: ev.message });
                return;
              } else if (ev.kind === "zero_check") {
                finish({ kind: "zero_check", tempC: latestTempC, message: ev.message });
                return;
              } else if (ev.kind === "tds") {
                const resolvedTemp = ev.tempC ?? latestTempC ?? 24.0;
                finish({ kind: "ok", tdsPct: ev.tdsPct, tempC: resolvedTemp });
                return;
              }
            }
          });

          void (async () => {
            try {
              if (freshlyPaired) {
                await writeBleCharacteristic(r2Sess.writeChar, DIFLUID_R2_CMD_SET_CELSIUS);
                await delayMs(cmdDelayMs);
                await writeBleCharacteristic(r2Sess.writeChar, DIFLUID_R2_CMD_ENABLE_AUTO_NOTIFY);
                await delayMs(triggerDelayMs);
              }
              await writeBleCharacteristic(r2Sess.writeChar, DIFLUID_R2_CMD_TRIGGER_SINGLE);
            } catch (writeErr) {
              const msg = writeErr instanceof Error ? writeErr.message : String(writeErr);
              finish({ kind: "error", message: `Failed to trigger DiFluid R2 test: ${msg}` });
            }
          })();
        });

        if (outcome.kind === "zero_check") {
          return {
            ok: false,
            zeroCheck: true,
            deviceName: r2Sess.deviceName,
            tdsPct: 0,
            tempC: outcome.tempC,
            message: outcome.message,
          };
        }

        if (outcome.kind === "error") {
          return {
            ok: false,
            deviceName: r2Sess.deviceName,
            tdsPct: null,
            tempC: latestTempC,
            message: outcome.message,
          };
        }

        if (outcome.kind === "timeout") {
          return {
            ok: false,
            deviceName: r2Sess.deviceName,
            tdsPct: null,
            tempC: latestTempC,
            message: `Paired with ${r2Sess.deviceName}, but no TDS measurement arrived within ${(readTimeoutMs / 1000).toFixed(1)}s. Confirm a coffee drop is in the prism dish and tap Read DiFluid R2 again.`,
          };
        }

        const reading: RefractometerReading = {
          timestampMs: Date.now(),
          tdsPct: outcome.tdsPct,
          tempC: outcome.tempC,
        };
        for (const cb of refractometerListeners) {
          cb(reading);
        }
        return {
          ok: true,
          deviceName: r2Sess.deviceName,
          tdsPct: outcome.tdsPct,
          tempC: outcome.tempC,
          message: `${r2Sess.deviceName} measured ${outcome.tdsPct.toFixed(2)}% TDS @ ${outcome.tempC.toFixed(1)}°C.`,
        };
      } catch (err) {
        cleanupR2Session();
        if (isBleUserCancelError(err)) {
          return {
            ok: false,
            cancelled: true,
            deviceName: "",
            tdsPct: null,
            tempC: null,
            message: "DiFluid R2 Bluetooth pairing cancelled.",
          };
        }
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          deviceName: "",
          tdsPct: null,
          tempC: null,
          message: `DiFluid R2 Bluetooth read failed: ${msg}`,
        };
      }
    },
    getConnectionState(kind?: HardwareDeviceKind): HardwareConnectionState {
      if (!kind) return connectionState;
      return connected.some((device) => device.kind === kind) ? "connected" : "disconnected";
    },
    getConnectedDevices(): HardwareDeviceDescriptor[] {
      return [...connected];
    },
    async scan(kind: HardwareDeviceKind): Promise<HardwareDeviceDescriptor[]> {
      if (!xbloom.isSupported()) {
        notifyConnection(
          "disconnected",
          undefined,
          `Web Bluetooth is not supported in this browser for ${kind} scanning.`,
        );
        return [];
      }
      if (kind === "smart_brewer") {
        await xbloom.connect();
        return connected.filter((d) => d.kind === "smart_brewer");
      }
      return [];
    },
    async connect(deviceId: string): Promise<HardwareDeviceDescriptor> {
      if (deviceId === "xbloom" || deviceId.toLowerCase().includes("xbloom")) {
        const st = await xbloom.connect();
        const desc = connected.find((d) => d.kind === "smart_brewer") ?? {
          id: st.deviceId || "xbloom",
          name: st.deviceName || "xBloom",
          brand: "xBloom",
          kind: "smart_brewer" as const,
          transport: "web-bluetooth" as const,
        };
        return desc;
      }
      const error = `Hardware GATT driver for '${deviceId}' is not yet active (use 'xbloom' for xBloom BLE).`;
      notifyConnection("error", undefined, error);
      throw new Error(error);
    },
    async disconnect(deviceId?: string): Promise<void> {
      if (!deviceId || connected.some((d) => d.id === deviceId && d.kind === "smart_brewer")) {
        await xbloom.disconnect();
      }
      if (connected.length === 0) {
        notifyConnection("disconnected");
        return;
      }
      if (!deviceId) {
        connected.length = 0;
        notifyConnection("disconnected");
        return;
      }
      const idx = connected.findIndex((d) => d.id === deviceId);
      if (idx >= 0) {
        const [removed] = connected.splice(idx, 1);
        notifyConnection(connected.length > 0 ? "connected" : "disconnected", removed);
      }
    },
    async tareScale(): Promise<void> {
      if (xbloom.getState().connected) {
        await xbloom.tareScale();
      }
      if (activeNativeScaleConnected) {
        const nativePlugin = getNativeXBloomPlugin();
        await nativePlugin?.tareScale?.().catch(() => undefined);
      } else if (activeScaleWriteChar) {
        const cmd =
          activeScaleProtocol === "difluid"
            ? SCALE_CMD_DIFLUID_TARE
            : activeScaleProtocol === "decent"
              ? SCALE_CMD_DECENT_TARE
              : activeScaleProtocol === "bookoo"
                ? SCALE_CMD_BOOKOO_TARE
                : activeScaleProtocol === "felicita"
                  ? SCALE_CMD_FELICITA_TARE
                  : null;
        if (cmd) {
          await writeBleCharacteristic(activeScaleWriteChar, cmd).catch(() => undefined);
        }
      }
    },
    onScaleReading(cb: (reading: ScaleReading) => void): HardwareUnsubscribe {
      scaleListeners.add(cb);
      return () => {
        scaleListeners.delete(cb);
      };
    },
    onRefractometerReading(cb: (reading: RefractometerReading) => void): HardwareUnsubscribe {
      refractometerListeners.add(cb);
      return () => {
        refractometerListeners.delete(cb);
      };
    },
    onSmartBrewerTelemetry(cb: (telemetry: SmartBrewerTelemetry) => void): HardwareUnsubscribe {
      brewerListeners.add(cb);
      return () => {
        brewerListeners.delete(cb);
      };
    },
    onConnectionChange(
      cb: (
        state: HardwareConnectionState,
        device?: HardwareDeviceDescriptor,
        error?: string,
      ) => void,
    ): HardwareUnsubscribe {
      connectionListeners.add(cb);
      return () => {
        connectionListeners.delete(cb);
      };
    },
    dispose(): void {
      cleanupScaleConnection();
      cleanupR2Session();
      unsubXBloomState();
      unsubXBloomTelemetry();
      xbloom.dispose();
      nfc.dispose();
      connected.length = 0;
      scaleListeners.clear();
      refractometerListeners.clear();
      brewerListeners.clear();
      connectionListeners.clear();
    },
  };
}
