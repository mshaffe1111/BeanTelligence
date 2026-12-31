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
import { createXBloomBleClient } from "./xbloomBle.ts";
import type { XBloomBleClient } from "./xbloomBle.ts";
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
  readonly deviceName: string;
  readonly tdsPct: number | null;
  readonly tempC: number | null;
  readonly message: string;
}

export interface BleHardwareSeamOptions {
  readonly nfcVaultLookup?: XBloomCardVaultLookup;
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

const BLE_SCALE_SERVICES: readonly (number | string)[] = [
  0x181d, // Bluetooth SIG Weight Scale Service
  0x1820, // Acaia Lunar / Pearl IPSS
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // Acaia Pyxis / Lunar 2021 Transparent UART
  0xfff0, // Decent Scale
  0xffe0, // Bookoo / Felicita / Timemore / Generic UART scale
  0x0ffe, // Eureka / Hiroia scale
];

const BLE_SCALE_NAME_PREFIXES = [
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

const BLE_REFRACTOMETER_SERVICES: readonly (number | string)[] = [
  0x00ff, // DiFluid R2 primary custom GATT service
  0xffe0, // DiFluid / generic fallback GATT service
];

interface MinimalWebBleCharacteristic {
  uuid: string;
  properties?: { notify?: boolean; indicate?: boolean; read?: boolean; write?: boolean; writeWithoutResponse?: boolean };
  value?: DataView | null;
  startNotifications?: () => Promise<unknown>;
  stopNotifications?: () => Promise<unknown>;
  readValue?: () => Promise<DataView>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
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

/**
 * Best-effort decoder for standard coffee scale GATT frames:
 * - Decent Scale (`0x03 0xCE` or `0x03 0xCA`, signed int16 BE / 10)
 * - Bookoo / Timemore (`0x03 0x0B`, signed 24-bit weight / 100)
 * - Bluetooth SIG `0x2A9D` Weight Measurement (flags + uint16 LE * 0.005 kg)
 * - ASCII/UTF-8 weight payloads (e.g. Felicita / UART `" 124.3 g"`)
 */
function parseBleScaleWeightBytes(bytes: Uint8Array): number | null {
  if (bytes.length < 2) return null;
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
 * Best-effort decoder for DiFluid R2 Extract BLE notification frames (`0xDF 0xDF ...`)
 * or plain ASCII `"TDS:1.38,T:24.1"` payloads.
 */
function parseDiFluidR2Bytes(
  bytes: Uint8Array,
): { tdsPct: number; tempC: number } | null {
  if (bytes.length >= 9 && bytes[0] === 0xdf && bytes[1] === 0xdf && bytes[2] === 0x03) {
    // DiFluid R2 test-result packet: tempC*10 (u16 BE at [5..6]), tdsPct*100 (u16 BE at [7..8])
    const tempRaw = (bytes[5]! << 8) | bytes[6]!;
    const tdsRaw = (bytes[7]! << 8) | bytes[8]!;
    const tempC = tempRaw > 1000 ? tempRaw / 100 : tempRaw / 10;
    const tdsPct = tdsRaw / 100;
    if (tdsPct > 0 && tdsPct <= 30 && tempC >= 0 && tempC <= 100) {
      return {
        tdsPct: Math.round(tdsPct * 100) / 100,
        tempC: Math.round(tempC * 10) / 10,
      };
    }
  }
  const text = new TextDecoder().decode(bytes);
  const tdsMatch = text.match(/tds\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
  if (tdsMatch) {
    const tdsPct = Number.parseFloat(tdsMatch[1]!);
    const tempMatch = text.match(/t(?:emp)?\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
    const tempC = tempMatch ? Number.parseFloat(tempMatch[1]!) : 24.0;
    if (Number.isFinite(tdsPct) && tdsPct > 0 && tdsPct <= 30) {
      return {
        tdsPct: Math.round(tdsPct * 100) / 100,
        tempC: Number.isFinite(tempC) ? Math.round(tempC * 10) / 10 : 24.0,
      };
    }
  }
  return null;
}

export function createBleHardwareSeam(options?: BleHardwareSeamOptions): AppHardwarePort {
  const xbloom = createXBloomBleClient();
  const nfc = createXBloomNfcController({ vaultLookup: options?.nfcVaultLookup });

  let connectionState: HardwareConnectionState = "disconnected";
  const connected: HardwareDeviceDescriptor[] = [];
  let activeScaleDevice: MinimalWebBleDevice | null = null;
  let activeScaleCleanup: (() => void) | null = null;
  let lastScaleWeightSample: { ts: number; g: number } | null = null;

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
    lastScaleWeightSample = null;
    const scaleIdx = connected.findIndex((d) => d.kind === "scale");
    if (scaleIdx >= 0) {
      const [removed] = connected.splice(scaleIdx, 1);
      notifyConnection(connected.length > 0 ? "connected" : "disconnected", removed);
    }
  };

  return {
    xbloom,
    nfc,
    isSupported(): boolean {
      return xbloom.isSupported() || getWebBluetoothApi() !== null;
    },
    async connectBleScale(): Promise<BleScaleConnectResult> {
      const bt = getWebBluetoothApi();
      if (!bt) {
        return {
          ok: false,
          deviceName: "",
          message:
            "Web Bluetooth is unavailable in this browser. Use Chrome or Edge on desktop/Android, or toggle Bench Scale (Dry-Run) to test live weight & flow.",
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
            const chars = await svc.getCharacteristics();
            for (const ch of chars) {
              if (!ch.properties?.notify && !ch.properties?.indicate) continue;
              const onValue = (ev: Event): void => {
                const target = ev.target as MinimalWebBleCharacteristic | null;
                const dv = target?.value ?? ch.value;
                if (!dv) return;
                const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
                const weightG = parseBleScaleWeightBytes(bytes);
                if (weightG === null) return;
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
      cleanupScaleConnection();
    },
    async readBleRefractometer(): Promise<BleRefractometerReadResult> {
      const bt = getWebBluetoothApi();
      if (!bt) {
        return {
          ok: false,
          deviceName: "",
          tdsPct: null,
          tempC: null,
          message:
            "Web Bluetooth is unavailable in this browser for DiFluid R2. Use Chrome/Edge or click Sample R2 (Dry-Run) to test the refractometer workflow.",
        };
      }
      let device: MinimalWebBleDevice | null = null;
      try {
        device = await bt.requestDevice({
          filters: [
            { namePrefix: "R2" },
            { namePrefix: "DiFluid" },
            { services: [0x00ff] },
          ],
          optionalServices: [...BLE_REFRACTOMETER_SERVICES],
        });
        const deviceName = device.name || "DiFluid R2";
        const server = await device.gatt?.connect();
        if (!server) {
          return {
            ok: false,
            deviceName,
            tdsPct: null,
            tempC: null,
            message: `${deviceName} did not expose a GATT server.`,
          };
        }

        const parsed = await new Promise<{ tdsPct: number; tempC: number } | null>((resolve) => {
          let settled = false;
          const finish = (val: { tdsPct: number; tempC: number } | null): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(val);
          };
          const timer = setTimeout(() => finish(null), 4500);

          void (async () => {
            try {
              const services = await server.getPrimaryServices();
              for (const svc of services) {
                const chars = await svc.getCharacteristics();
                for (const ch of chars) {
                  if (ch.properties?.read && ch.readValue) {
                    try {
                      const dv = await ch.readValue();
                      const hit = parseDiFluidR2Bytes(
                        new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength),
                      );
                      if (hit) {
                        finish(hit);
                        return;
                      }
                    } catch {
                      // Not all characteristics are readable
                    }
                  }
                  if (ch.properties?.notify || ch.properties?.indicate) {
                    const onNotify = (ev: Event): void => {
                      const target = ev.target as MinimalWebBleCharacteristic | null;
                      const dv = target?.value ?? ch.value;
                      if (!dv) return;
                      const hit = parseDiFluidR2Bytes(
                        new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength),
                      );
                      if (hit) {
                        ch.removeEventListener?.("characteristicvaluechanged", onNotify);
                        finish(hit);
                      }
                    };
                    ch.addEventListener?.("characteristicvaluechanged", onNotify);
                    try {
                      await ch.startNotifications?.();
                    } catch {
                      ch.removeEventListener?.("characteristicvaluechanged", onNotify);
                    }
                  }
                }
              }
            } catch {
              finish(null);
            }
          })();
        });

        try {
          device.gatt?.disconnect();
        } catch {
          // Ignore disconnect cleanup
        }

        if (!parsed) {
          return {
            ok: false,
            deviceName,
            tdsPct: null,
            tempC: null,
            message: `Paired with ${deviceName}, but no TDS measurement frame arrived within 4.5s. Press Test on your R2 and try again.`,
          };
        }

        const reading: RefractometerReading = {
          timestampMs: Date.now(),
          tdsPct: parsed.tdsPct,
          tempC: parsed.tempC,
        };
        for (const cb of refractometerListeners) {
          cb(reading);
        }
        return {
          ok: true,
          deviceName,
          tdsPct: parsed.tdsPct,
          tempC: parsed.tempC,
          message: `${deviceName} measured ${parsed.tdsPct.toFixed(2)}% TDS @ ${parsed.tempC.toFixed(1)}°C.`,
        };
      } catch (err) {
        if (device?.gatt?.connected) {
          try {
            device.gatt.disconnect();
          } catch {
            // Ignore cleanup failure
          }
        }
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
      cb: (state: HardwareConnectionState, device?: HardwareDeviceDescriptor, error?: string) => void,
    ): HardwareUnsubscribe {
      connectionListeners.add(cb);
      return () => {
        connectionListeners.delete(cb);
      };
    },
    dispose(): void {
      cleanupScaleConnection();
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
