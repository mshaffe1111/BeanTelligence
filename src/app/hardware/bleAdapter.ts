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

export interface BleHardwareSeamOptions {
  readonly nfcVaultLookup?: XBloomCardVaultLookup;
}

export interface AppHardwarePort extends HardwareDevicePort {
  readonly xbloom: XBloomBleClient;
  readonly nfc: XBloomNfcController;
  dispose(): void;
}

export function createBleHardwareSeam(options?: BleHardwareSeamOptions): AppHardwarePort {
  const xbloom = createXBloomBleClient();
  const nfc = createXBloomNfcController({ vaultLookup: options?.nfcVaultLookup });

  let connectionState: HardwareConnectionState = "disconnected";
  const connected: HardwareDeviceDescriptor[] = [];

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

  return {
    xbloom,
    nfc,
    isSupported(): boolean {
      return xbloom.isSupported();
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
