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

export interface AppHardwarePort extends HardwareDevicePort {
  dispose(): void;
}

interface NavigatorWithBluetooth {
  bluetooth?: {
    requestDevice?: (options: { acceptAllDevices?: boolean }) => Promise<{ id: string; name?: string }>;
  };
}

function detectWebBleSupport(): boolean {
  const nav = globalThis.navigator as NavigatorWithBluetooth | undefined;
  return Boolean(nav?.bluetooth && typeof nav.bluetooth.requestDevice === "function");
}

export function createBleHardwareSeam(): AppHardwarePort {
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

  return {
    isSupported(): boolean {
      return detectWebBleSupport();
    },
    getConnectionState(kind?: HardwareDeviceKind): HardwareConnectionState {
      if (!kind) return connectionState;
      return connected.some((device) => device.kind === kind) ? "connected" : "disconnected";
    },
    getConnectedDevices(): HardwareDeviceDescriptor[] {
      return [...connected];
    },
    async scan(kind: HardwareDeviceKind): Promise<HardwareDeviceDescriptor[]> {
      if (!detectWebBleSupport()) {
        notifyConnection(
          "disconnected",
          undefined,
          `Web Bluetooth is not supported in this browser for ${kind} scanning.`,
        );
        return [];
      }
      // Phase 2 GATT driver discovery plugs in here without changing consumers.
      return [];
    },
    async connect(deviceId: string): Promise<HardwareDeviceDescriptor> {
      const error = `Hardware GATT connection for '${deviceId}' is staged for Phase 2 BLE drivers.`;
      notifyConnection("error", undefined, error);
      throw new Error(error);
    },
    async disconnect(deviceId?: string): Promise<void> {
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
      connected.length = 0;
      scaleListeners.clear();
      refractometerListeners.clear();
      brewerListeners.clear();
      connectionListeners.clear();
    },
  };
}
