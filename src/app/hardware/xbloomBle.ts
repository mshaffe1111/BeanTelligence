/**
 * Hardware-verified xBloom Original & Studio (J15 / V12.0D.500) Web Bluetooth GATT Engine.
 *
 * Implements the verified binary wire protocol over FFE1 (strictly writeWithoutResponse ATT 0x52)
 * and FFE2 (telemetry, ACK, knob readback 8105..8109, and machine-top NFC Pod scan 40501):
 *   - Targeted single-service 0xE0FF discovery first (no 15-request GATT discovery storm)
 *   - Universal 350ms post-connect LL/MTU settle across Windows, Android, and macOS
 *   - Serialized GATT operation mutex (`createGattOpQueue`) preventing Chromium overlap crashes
 *   - Clean FFE2 subscribe + retry-once + paced fallback (NEVER reads FFE3 or sends ATT 0x12 to FFE1)
 *   - Verified session handshake: 0xA4 (8100) -> 0x56 (8022) + post-0x56 settle before recipe push
 *   - Strict <=20B standalone ArrayBuffer chunking for un-negotiated 23B ATT MTU stacks
 *   - Verified opcode sequence: 8100 -> 8102 -> 8104 -> 8001/8004 -> 8002 (+ pause/resume/stop/tare)
 *   - 1024 B MTU stream reassembler for split/coalesced `58 02 07` and legacy `58 42` frames
 *   - Ring-buffered diagnostic log + injectable transport seam for deterministic testing
 */

export const ANDROID_APK_DOWNLOAD_URL =
  "https://github.com/mshaffe1111/BeanTelligence/releases/latest/download/BeanTelligence-Android.apk";

export interface XBloomNativePluginListenerHandle {
  remove(): Promise<void> | void;
}

export interface XBloomNativePluginLike {
  connect(opts?: { timeoutMs?: number }): Promise<{
    readonly ok?: boolean;
    readonly connected?: boolean;
    readonly deviceId?: string;
    readonly deviceName?: string;
    readonly mtu?: number;
    readonly notifyActive?: boolean;
    readonly diagLog?: readonly string[];
    readonly error?: string;
  }>;
  writeFrame(opts: {
    readonly hex: string;
    readonly waitAck?: boolean;
    readonly timeoutMs?: number;
  }): Promise<{ readonly ok?: boolean; readonly error?: string }>;
  disconnect(): Promise<{ readonly ok?: boolean }>;
  getStatus?(): Promise<{
    readonly connected?: boolean;
    readonly deviceId?: string;
    readonly deviceName?: string;
    readonly diagLog?: readonly string[];
  }>;
  startNfcScan?(): Promise<{ readonly ok?: boolean; readonly error?: string }>;
  stopNfcScan?(): Promise<{ readonly ok?: boolean }>;
  applyOtaUpdate?(opts: {
    readonly bundleUrl: string;
    readonly buildId: string;
  }): Promise<{ readonly ok?: boolean; readonly buildId?: string; readonly error?: string }>;
  resetOtaUpdate?(): Promise<{ readonly ok?: boolean }>;
  readDiFluidR2?(opts?: { timeoutMs?: number }): Promise<{
    readonly ok?: boolean;
    readonly deviceName?: string;
    readonly tdsPct?: number | null;
    readonly tempC?: number | null;
    readonly zeroCheck?: boolean;
    readonly error?: string;
  }>;
  connectScale?(opts?: { timeoutMs?: number }): Promise<{
    readonly ok?: boolean;
    readonly deviceName?: string;
    readonly error?: string;
  }>;
  disconnectScale?(): Promise<{ readonly ok?: boolean }>;
  tareScale?(): Promise<{ readonly ok?: boolean }>;
  addListener(
    eventName: string,
    listener: (payload: Record<string, unknown>) => void,
  ): Promise<XBloomNativePluginListenerHandle> | XBloomNativePluginListenerHandle;
}

interface CapacitorGlobalLike {
  readonly isNativePlatform?: () => boolean;
  readonly getPlatform?: () => string;
  readonly Plugins?: {
    readonly XBloomNative?: XBloomNativePluginLike;
  };
}

function getCapacitorGlobal(): CapacitorGlobalLike | null {
  const g = globalThis as { Capacitor?: CapacitorGlobalLike };
  return g.Capacitor ?? null;
}

export function getNativeXBloomPlugin(): XBloomNativePluginLike | null {
  const cap = getCapacitorGlobal();
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) {
    return null;
  }
  return cap.Plugins?.XBloomNative ?? null;
}

export function isNativeAndroidApk(): boolean {
  const cap = getCapacitorGlobal();
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) {
    return false;
  }
  if (typeof cap.getPlatform === "function") {
    const plat = cap.getPlatform();
    if (plat && plat.toLowerCase() !== "android") return false;
  }
  return true;
}

export function isAndroidWebBrowser(): boolean {
  if (isNativeAndroidApk()) return false;
  const ua = globalThis.navigator?.userAgent ?? "";
  return /android/i.test(ua);
}

export const XBLOOM_UUID = {
  PRIMARY_SVC: "0000e0ff-3c17-d293-8e48-14fe2e4da212",
  SIG_E0FF_SVC: "0000e0ff-0000-1000-8000-00805f9b34fb",
  SHORT_FFE0_SVC: "0000ffe0-0000-1000-8000-00805f9b34fb",
  VENDOR_FFE0_SVC: "0000ffe0-3c17-d293-8e48-14fe2e4da212",
  SPLIT_FFE5_SVC: "0000ffe5-0000-1000-8000-00805f9b34fb",
  SHARED_FFF0_SVC: "0000fff0-0000-1000-8000-00805f9b34fb",
  FF00_SVC: "0000ff00-0000-1000-8000-00805f9b34fb",
  REV_E0FF_SVC: "12a24d2e-fe14-488e-93d2-173ce0ff0000",
  OTA_SVC: "12a24d2e-fe14-488e-93d2-173cffe00000",
  DEVICE_INFO_SVC: "0000180a-0000-1000-8000-00805f9b34fb",
  BATTERY_SVC: "0000180f-0000-1000-8000-00805f9b34fb",
  FIRMWARE_REV_CHAR: "00002a26-0000-1000-8000-00805f9b34fb",
  VENDOR_WRITE_FFE1: "0000ffe1-3c17-d293-8e48-14fe2e4da212",
  VENDOR_NOTIFY_FFE2: "0000ffe2-3c17-d293-8e48-14fe2e4da212",
  VENDOR_AUX_FFE3: "0000ffe3-3c17-d293-8e48-14fe2e4da212",
  SHORT_WRITE_FFE1: "0000ffe1-0000-1000-8000-00805f9b34fb",
  SHORT_NOTIFY_FFE2: "0000ffe2-0000-1000-8000-00805f9b34fb",
  SHORT_AUX_FFE3: "0000ffe3-0000-1000-8000-00805f9b34fb",
} as const;

export const XBLOOM_OPTIONAL_SERVICES: readonly string[] = [
  XBLOOM_UUID.PRIMARY_SVC,
  XBLOOM_UUID.SIG_E0FF_SVC,
  XBLOOM_UUID.SHORT_FFE0_SVC,
  XBLOOM_UUID.VENDOR_FFE0_SVC,
  XBLOOM_UUID.SPLIT_FFE5_SVC,
  XBLOOM_UUID.SHARED_FFF0_SVC,
  XBLOOM_UUID.FF00_SVC,
  XBLOOM_UUID.REV_E0FF_SVC,
  XBLOOM_UUID.OTA_SVC,
  XBLOOM_UUID.DEVICE_INFO_SVC,
  XBLOOM_UUID.BATTERY_SVC,
];

export const XBLOOM_CMD = {
  HANDSHAKE: 8100, // 0x1FA4: session wake / MTU ([185, 1])
  BYPASS_DOSE: 8102, // 0x1FA6: [0, 0, doseG]
  SET_CUP: 8104, // 0x1FA8: [floatBits(cupMax), floatBits(cupMin)]
  RECIPE_GRIND: 8001, // 0x1F41: recipe blob WITH grinder ON
  RECIPE_NO_GRIND: 8004, // 0x1F44: recipe blob WITH grinder OFF (pre-ground)
  EXECUTE: 8002, // 0x1F42: execute armed recipe brew
  QUIT_GRINDER: 8012, // 0x1F4C: exit grinder screen -> home
  QUIT_BREWER: 8013, // 0x1F4D: exit brewer screen -> home
  QUIT_SCALE: 8014, // 0x1F4E: exit scale screen -> home
  QUIT_RECIPE: 8017, // 0x1F51: exit armed recipe prompt -> home
  BACK_TO_HOME: 8022, // 0x1F56: status query / standby home
  TARE: 8500, // 0x2134: zero integrated scale
  BREW_PAUSE: 40518, // 0x9E46: pause brew (or confirm awaiting_confirm activity 30)
  BREW_STOP: 40519, // 0x9E47: stop / cancel full brew
  BREW_RESUME: 40524, // 0x9E4C: resume paused brew
  MODE_TYPE: 11511, // 0x2CF7: Type-2 mode switch (pro=00000000, auto=91327856)
  SLOT_RECIPE_SEND: 11510, // 0x2CF6: Type-2 EasyMode A/B/C slot write
} as const;

export type XBloomRefusalKind =
  | "no_water"
  | "no_beans"
  | "not_on_home_screen"
  | "not_ready"
  | "restore_incomplete"
  | "recipe_rejected"
  | "machine_busy";

export const XBLOOM_REFUSAL_MASKS: ReadonlyArray<
  readonly [number, XBloomRefusalKind, string]
> = [
  [0x000040, "no_water", "Water tank is low: refill water tank first."],
  [0x000800, "not_on_home_screen", "Switch xBloom to its Home/Standby screen and retry."],
  [0x001000, "not_on_home_screen", "Switch xBloom to its Home/Standby screen and retry."],
  [0x100000, "not_ready", "xBloom is calibrating or waking up: return to Standby and retry."],
  [0x200000, "restore_incomplete", "xBloom is finishing startup: wait a moment and retry."],
  [0x400000, "recipe_rejected", "xBloom rejected recipe water or pour bounds: check dose and pours."],
  [0x800000, "machine_busy", "xBloom is busy with another action: wait or press Stop first."],
  [0x000100, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x000200, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x000400, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x004000, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x010000, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x020000, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x040000, "machine_busy", "xBloom is busy: wait until current task finishes."],
  [0x080000, "machine_busy", "xBloom is busy: wait until current task finishes."],
];

export type XBloomModel = "studio" | "original";
export type XBloomVessel = "omni2" | "xpod" | "third_party" | "tea";
export type XBloomPourPattern = "center" | "circular" | "spiral";
export type XBloomAgitation = "none" | "before" | "after" | "both";
export type XBloomStage =
  | "idle"
  | "armed"
  | "grinding"
  | "blooming"
  | "pouring"
  | "draining"
  | "paused"
  | "done"
  | "error"
  | "active";
export type XBloomModule = "home" | "grinder" | "brewer" | "scale" | "auto";
export type XBloomWriteMode = "without-response" | "with-response" | "blind-no-response";
export type XBloomNotifyMode = "none" | "notify" | "paced";
export type XBloomErrorCode =
  | ""
  | "ble_unsupported"
  | "picker_cancelled"
  | "gatt_missing_ffe1"
  | "gatt_att_blocked"
  | "gatt_wedged"
  | "gatt_connect_failed"
  | "xbloom_refused"
  | "xbloom_cmd_error";

export interface XBloomPourStepInput {
  readonly volumeMl: number;
  readonly tempC: number | "RT" | "BP";
  readonly pattern?: XBloomPourPattern | "centered" | "ring" | "river" | 0 | 1 | 2;
  readonly agitation?: XBloomAgitation | boolean | 0 | 1 | 2 | 3;
  readonly pauseS?: number;
  readonly flowRateMls?: number;
}

export interface XBloomRecipeProfile {
  readonly name?: string;
  readonly model?: XBloomModel;
  readonly vessel?: XBloomVessel;
  readonly doseG: number;
  readonly ratio?: number;
  readonly grindStep?: number;
  readonly grindRpm?: number;
  readonly preGround?: boolean;
  readonly grinderOn?: boolean;
  readonly agitationLockedOff?: boolean;
  readonly pours: readonly XBloomPourStepInput[];
}

export interface XBloomEncodeOptions {
  readonly preGround?: boolean;
  readonly wholeBean?: boolean;
}

export interface XBloomEncodedRecipeBlob {
  readonly blob: Uint8Array;
  readonly doseG: number;
  readonly preGround: boolean;
  readonly grindByte: number;
  readonly rpmByte: number;
  readonly ratioX10: number;
  readonly totalMl: number;
  readonly vessel: XBloomVessel;
  readonly recipeCmd: number;
}

export interface XBloomLoadFrame {
  readonly name: "handshake" | "bypass_dose" | "set_cup" | "recipe";
  readonly code: number;
  readonly frame: Uint8Array;
}

export interface XBloomLoadBundle {
  readonly frames: readonly XBloomLoadFrame[];
  readonly meta: XBloomEncodedRecipeBlob;
}

export interface XBloomTelemetryFrame {
  readonly packetType: "telemetry" | "ack" | "scale" | "water" | "machine_info";
  readonly cmd: number;
  readonly opcode: number;
  readonly statusMarker?: number;
  readonly stage: XBloomStage | null;
  readonly tempC: number | null;
  readonly weightG: number | null;
  readonly waterMl: number | null;
  readonly pourIndex: number | null;
  readonly activity: number | null;
  readonly module: XBloomModule | null;
  readonly waterEnough: boolean | null;
  readonly fwVersion: string | null;
  readonly serial: string | null;
  readonly hwModel: string | null;
  readonly grindSizeCurrent: number | null;
  readonly grindRpmCurrent?: number | null;
  readonly ratioCurrent?: number | null;
  readonly scannedPodId?: string | null;
  readonly mode: "auto" | "pro" | null;
  readonly sleeping?: boolean;
  readonly tared?: boolean;
  readonly refusal: XBloomRefusalKind | null;
  readonly refusalCode: number | null;
  readonly refusalMessage: string | null;
  readonly takenOnResend: boolean;
  readonly checksumValid: boolean;
}

export interface XBloomBleDiagnosticEntry {
  readonly seq: number;
  readonly timestampMs: number;
  readonly level: "info" | "warn" | "error";
  readonly message: string;
}

export interface XBloomClientState {
  readonly supported: boolean;
  readonly connected: boolean;
  readonly connecting: boolean;
  readonly connectPhase: string;
  readonly deviceId: string;
  readonly deviceName: string;
  readonly activeGattLabel: string;
  readonly writeMode: XBloomWriteMode;
  readonly notifyMode: XBloomNotifyMode;
  readonly handshakeOk: boolean;
  readonly writeReady: boolean;
  readonly recipeArmed: boolean;
  readonly armedSignature: string;
  readonly stage: XBloomStage;
  readonly module: XBloomModule;
  readonly activity: number | null;
  readonly pourIndex: number | null;
  readonly weightG: number | null;
  readonly waterMl: number | null;
  readonly tempC: number | null;
  readonly grindSizeCurrent?: number | null;
  readonly grindRpmCurrent?: number | null;
  readonly ratioCurrent?: number | null;
  readonly lastScannedPodId: string;
  readonly fwVersion: string;
  readonly serial: string;
  readonly hwModel: string;
  readonly waterOk: boolean | null;
  readonly rxCount: number;
  readonly attProbeSummary: string;
  readonly lastErrorCode: XBloomErrorCode;
  readonly lastError: string;
}

export interface XBloomGattCharacteristicProps {
  readonly read?: boolean;
  readonly write?: boolean;
  readonly writeWithoutResponse?: boolean;
  readonly notify?: boolean;
  readonly indicate?: boolean;
}

export interface XBloomGattCharacteristicInfo {
  readonly uuid: string;
  readonly properties?: XBloomGattCharacteristicProps;
}

export interface XBloomGattServiceInfo {
  readonly uuid: string;
  readonly characteristics: readonly XBloomGattCharacteristicInfo[];
}

export interface XBloomDiscoveredProfile {
  readonly writeServiceUuid: string;
  readonly writeUuid: string;
  readonly notifyServiceUuid: string | null;
  readonly notifyUuid: string | null;
  readonly readProbeServiceUuid: string | null;
  readonly readProbeUuid: string | null;
  readonly altWriteServiceUuid: string | null;
  readonly altWriteUuid: string | null;
}

export interface XBloomWriteOptions {
  readonly withoutResponse: boolean;
  readonly timeoutMs?: number;
}

export interface XBloomGattLink {
  readonly deviceId: string;
  readonly name: string;
  isConnected(): boolean;
  isWedged?(): boolean;
  discoverServices(candidateUuids: readonly string[]): Promise<readonly XBloomGattServiceInfo[]>;
  getCharacteristicProperties?(
    serviceUuid: string,
    charUuid: string,
  ): XBloomGattCharacteristicProps | null;
  startNotifications(
    serviceUuid: string,
    charUuid: string,
    onBytes: (chunk: Uint8Array) => void,
    opts?: { timeoutMs?: number },
  ): Promise<void>;
  read(
    serviceUuid: string,
    charUuid: string,
    opts?: { timeoutMs?: number },
  ): Promise<Uint8Array>;
  write(
    serviceUuid: string,
    charUuid: string,
    bytes: Uint8Array,
    opts: XBloomWriteOptions,
  ): Promise<boolean>;
  resetConnection(opts?: { settleMs?: number }): Promise<void>;
  disconnect(): Promise<void>;
}

export interface XBloomTransportDevice {
  readonly deviceId: string;
  readonly name: string;
  readonly raw?: unknown;
}

export interface XBloomBleTransport {
  readonly kind: "web-bluetooth" | "capacitor-native" | "mock";
  isSupported(): boolean;
  isAndroid?(): boolean;
  requestDevice(opts?: { acceptAllDevices?: boolean }): Promise<XBloomTransportDevice>;
  connectGatt(
    device: XBloomTransportDevice,
    onDisconnect: () => void,
  ): Promise<XBloomGattLink>;
}

export interface XBloomBleTimings {
  readonly notifyStartMs: number;
  readonly notifyRetryMs: number;
  readonly notifySettleMs: number;
  readonly postConnectSettleMs: number;
  readonly postStatusSettleMs: number;
  readonly firstWriteMs: number;
  readonly steadyWriteMs: number;
  readonly probeReadMs: number;
  readonly probeWithRespMs: number;
  readonly resetSettleMs: number;
  readonly postDiscoverySettleMs: number;
  readonly chunkGapMs: number;
  readonly retryBackoffMs: readonly [number, number, number];
  readonly echoTimeoutMs: number;
  readonly pacedStepDelayMs: number;
  readonly confirmWatchMs: number;
}

export interface XBloomBleClientOptions {
  readonly transport?: XBloomBleTransport;
  readonly timings?: Partial<XBloomBleTimings>;
  readonly maxDiagEntries?: number;
}

export interface XBloomPushRecipeResult {
  readonly ok: boolean;
  readonly armed: boolean;
  readonly echoedCount: number;
  readonly preGround: boolean;
  readonly recipeCmd: number;
  readonly totalMl: number;
  readonly totalWireBytes: number;
  readonly frames: readonly Uint8Array[];
}

export interface XBloomStartBrewResult {
  readonly ok: boolean;
  readonly started: boolean;
  readonly stage: XBloomStage;
  readonly reason?: string;
}

export interface XBloomBleClient {
  isSupported(): boolean;
  getState(): XBloomClientState;
  subscribe(listener: (state: XBloomClientState) => void): () => void;
  onTelemetry(listener: (frame: XBloomTelemetryFrame) => void): () => void;
  connect(opts?: { acceptAllDevices?: boolean }): Promise<XBloomClientState>;
  disconnect(): Promise<void>;
  sendHandshake(): Promise<boolean>;
  pushRecipe(
    profile: XBloomRecipeProfile,
    opts?: XBloomEncodeOptions,
  ): Promise<XBloomPushRecipeResult>;
  startBrew(
    profile?: XBloomRecipeProfile,
    opts?: XBloomEncodeOptions & { forcePush?: boolean },
  ): Promise<XBloomStartBrewResult>;
  pauseBrew(): Promise<boolean>;
  resumeBrew(): Promise<boolean>;
  stopBrew(): Promise<boolean>;
  tareScale(): Promise<boolean>;
  backToHome(): Promise<boolean>;
  setMachineMode(mode: "pro" | "auto"): Promise<boolean>;
  getBleDiagnosticLog(): readonly XBloomBleDiagnosticEntry[];
  clearDiagnosticLog(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// 1. Binary Primitives, CRC-16/KERMIT & CRC-16/MODBUS
// ---------------------------------------------------------------------------

function normalizeUuid(u: string | number): string {
  if (typeof u === "number") {
    return `0000${(u & 0xffff).toString(16).padStart(4, "0")}-0000-1000-8000-00805f9b34fb`;
  }
  const s = String(u || "").trim().toLowerCase();
  if (/^[0-9a-f]{4}$/.test(s)) return `0000${s}-0000-1000-8000-00805f9b34fb`;
  if (/^0x[0-9a-f]{1,4}$/.test(s)) {
    return `0000${s.slice(2).padStart(4, "0")}-0000-1000-8000-00805f9b34fb`;
  }
  return s;
}

function shortUuid(u: string | null | undefined): string {
  const n = normalizeUuid(u ?? "");
  if (n.length >= 8 && n.startsWith("0000")) return `0x${n.slice(4, 8).toUpperCase()}`;
  return n.slice(0, 8) || "unknown";
}

function cleanZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

function toStandaloneU8(input: Uint8Array | ArrayBuffer | ArrayBufferView): Uint8Array {
  if (input instanceof Uint8Array) {
    if (input.byteOffset === 0 && input.byteLength === input.buffer.byteLength) {
      return input;
    }
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    return copy;
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input.slice(0));
  }
  const view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = String(hex || "").replace(/^0x/i, "").replace(/[^0-9a-f]/gi, "");
  if (clean.length < 2) return new Uint8Array(0);
  const len = clean.length >>> 1;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) & 0xff;
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i]! & 0xff).toString(16).padStart(2, "0");
  }
  return out;
}

export function crc16Kermit(bytes: Uint8Array): readonly [number, number] {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]! & 0xff;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x0001) !== 0 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
    }
  }
  return [crc & 0xff, (crc >>> 8) & 0xff];
}

export function crc16Modbus(bytes: Uint8Array): readonly [number, number] {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]! & 0xff;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x0001) !== 0 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
    }
  }
  return [crc & 0xff, (crc >>> 8) & 0xff];
}

function f32Round(v: number): number {
  const buf = new ArrayBuffer(4);
  const dv = new DataView(buf);
  dv.setFloat32(0, Number.isFinite(v) ? v : 0, true);
  return dv.getFloat32(0, true);
}

export function floatToUint32BitsLE(v: number): number {
  const buf = new ArrayBuffer(4);
  const dv = new DataView(buf);
  dv.setFloat32(0, Number.isFinite(v) ? v : 0, true);
  return dv.getUint32(0, true);
}

// ---------------------------------------------------------------------------
// 2. Wire Frame Encoder, Float32 Volume Gate, Recipe Blob & <=20B ATT Chunker
// ---------------------------------------------------------------------------

export function encodeXBloomWireFrame(
  cmdCode: number,
  dataOrInts?: Uint8Array | readonly number[],
  opts?: { frameType?: 1 | 2; deviceId?: number },
): Uint8Array {
  const frameType = (opts?.frameType ?? 1) & 0xff;
  const deviceId = (opts?.deviceId ?? 1) & 0xff;

  let dataBody: Uint8Array;
  if (dataOrInts instanceof Uint8Array) {
    dataBody = dataOrInts;
  } else if (Array.isArray(dataOrInts) && dataOrInts.length > 0) {
    dataBody = new Uint8Array(dataOrInts.length * 4);
    const dv = new DataView(dataBody.buffer, dataBody.byteOffset, dataBody.byteLength);
    for (let i = 0; i < dataOrInts.length; i++) {
      dv.setUint32(i * 4, dataOrInts[i]! >>> 0, true);
    }
  } else {
    dataBody = new Uint8Array(0);
  }

  const totalLen = (12 + dataBody.length) >>> 0;
  const body = new Uint8Array(10 + dataBody.length);
  const hdv = new DataView(body.buffer, body.byteOffset, 10);
  body[0] = 0x58;
  body[1] = deviceId;
  body[2] = frameType;
  hdv.setUint16(3, cmdCode & 0xffff, true);
  hdv.setUint32(5, totalLen, true);
  body[9] = 0x01;
  if (dataBody.length > 0) {
    body.set(dataBody, 10);
  }

  const crc = crc16Kermit(body);
  const out = new Uint8Array(body.length + 2);
  out.set(body, 0);
  out[body.length] = crc[0];
  out[body.length + 1] = crc[1];
  return out;
}

export function gateConsistentXBloomVolumes(
  srcVols: readonly number[],
  doseG: number,
): { readonly intVols: readonly number[]; readonly ratioX10: number } {
  let totalWater = 0;
  for (const v of srcVols) {
    totalWater += Math.max(0, Number(v) || 0);
  }
  if (doseG <= 0 || totalWater <= 0 || srcVols.length === 0) {
    return {
      intVols: srcVols.map((v) => Math.max(1, Math.round(Number(v) || 0))),
      ratioX10: 160,
    };
  }

  const r0 = Math.round((totalWater / doseG) * 10);
  const candidates = [r0, r0 + 1, r0 - 1, r0 + 2, r0 - 2];
  let chosenR: number | null = null;
  let targetTotal: number | null = null;

  for (const r of candidates) {
    if (r <= 0 || r > 0xff) continue;
    const prod = f32Round(f32Round(f32Round(r) / f32Round(10.0)) * f32Round(doseG));
    if (Math.trunc(prod) === Math.trunc(prod + 0.5)) {
      chosenR = r;
      targetTotal = Math.trunc(prod);
      break;
    }
  }

  if (targetTotal === null || chosenR === null) {
    chosenR = Math.max(1, Math.min(0xff, r0));
    targetTotal = Math.trunc(
      f32Round(f32Round(f32Round(chosenR) / f32Round(10.0)) * f32Round(doseG)),
    );
  }

  const ideal = srcVols.map((v) => (Math.max(0, Number(v) || 0) * targetTotal) / totalWater);
  const intVols = ideal.map((x) => Math.floor(x));
  let sumInt = 0;
  for (const iv of intVols) sumInt += iv;

  const deficit = targetTotal - sumInt;
  if (deficit > 0) {
    const order = ideal
      .map((val, idx) => ({ idx, rem: val - intVols[idx]! }))
      .sort((a, b) => b.rem - a.rem);
    for (let di = 0; di < deficit && di < order.length; di++) {
      intVols[order[di]!.idx] = intVols[order[di]!.idx]! + 1;
    }
  }

  return { intVols, ratioX10: chosenR & 0xff };
}

function resolvePreGroundFlag(
  profile: XBloomRecipeProfile,
  opts?: XBloomEncodeOptions,
): boolean {
  if (opts?.preGround === true || profile.preGround === true || profile.grinderOn === false) {
    return true;
  }
  if (profile.grindStep === 0 || profile.grindStep === 0xfe) {
    return true;
  }
  if (profile.grindStep == null && opts?.wholeBean !== true && profile.grinderOn !== true) {
    return true;
  }
  return false;
}

export function encodeXBloomRecipeBlob(
  profile: XBloomRecipeProfile,
  opts?: XBloomEncodeOptions,
): XBloomEncodedRecipeBlob {
  const preGround = resolvePreGroundFlag(profile, opts);
  const isOriginal = profile.model === "original";
  const maxGrindStep = isOriginal ? 30 : 80;
  const vessel: XBloomVessel = profile.vessel ?? "omni2";
  const rawDose = Math.round(Number(profile.doseG) || 15);
  const doseG = vessel === "xpod" ? 15 : Math.max(5, Math.min(25, rawDose));
  const rawStep =
    profile.grindStep != null && profile.grindStep !== 0xfe
      ? Number(profile.grindStep)
      : isOriginal
        ? 18
        : 45;
  const grindWire = preGround
    ? 0xfe
    : Math.max(1, Math.min(maxGrindStep, Math.round(rawStep))) & 0xff;
  const rawRpm = profile.grindRpm != null ? Number(profile.grindRpm) : 90;
  const rpmWire = preGround
    ? 0x00
    : isOriginal
      ? 90
      : Math.max(60, Math.min(120, Math.round((rawRpm || 80) / 10) * 10)) & 0xff;
  const shakeLocked = Boolean(profile.agitationLockedOff || vessel === "third_party");

  const fallbackTotalMl = Math.max(60, Math.round(doseG * (Number(profile.ratio) || 16)));
  let normalizedPours: readonly XBloomPourStepInput[];
  if (profile.pours.length >= 2) {
    normalizedPours = profile.pours;
  } else if (profile.pours.length === 1) {
    const only = profile.pours[0]!;
    const onlyVol = Number(only.volumeMl) || fallbackTotalMl;
    const bloomVol = Math.max(15, Math.round(onlyVol * 0.25));
    const mainVol = Math.max(15, onlyVol - bloomVol);
    normalizedPours = [
      {
        volumeMl: bloomVol,
        tempC: only.tempC ?? 93,
        pattern: "spiral",
        agitation: shakeLocked ? "none" : "after",
        pauseS: 30,
        flowRateMls: only.flowRateMls ?? 3.0,
      },
      {
        volumeMl: mainVol,
        tempC: only.tempC ?? 93,
        pattern: only.pattern ?? "spiral",
        agitation: "none",
        pauseS: only.pauseS ?? 0,
        flowRateMls: only.flowRateMls ?? 3.0,
      },
    ];
  } else {
    const bloomVol = Math.round(fallbackTotalMl * 0.25);
    normalizedPours = [
      {
        volumeMl: bloomVol,
        tempC: 93,
        pattern: "spiral",
        agitation: shakeLocked ? "none" : "after",
        pauseS: 30,
        flowRateMls: 3.0,
      },
      {
        volumeMl: fallbackTotalMl - bloomVol,
        tempC: 93,
        pattern: "spiral",
        agitation: "none",
        pauseS: 0,
        flowRateMls: 3.0,
      },
    ];
  }

  const srcVols = normalizedPours.map((p) => Math.max(1, Number(p.volumeMl) || 30));
  const { intVols, ratioX10 } = gateConsistentXBloomVolumes(srcVols, doseG);

  const parts: number[] = [];
  let totalMl = 0;

  for (let pi = 0; pi < normalizedPours.length; pi++) {
    const p = normalizedPours[pi]!;
    const vol = Math.max(1, intVols[pi] ?? 1);
    totalMl += vol;

    const tVal = p.tempC;
    const tStr = String(tVal ?? "").trim().toUpperCase();
    const tNum = typeof tVal === "number" ? tVal : Number(tVal);
    const tWire =
      tStr === "RT" || tVal === 0 || (Number.isFinite(tNum) && tNum > 0 && tNum <= 30)
        ? 20
        : tStr === "BP" || (Number.isFinite(tNum) && tNum >= 95.5)
          ? 98
          : Math.max(40, Math.min(95, Math.round(Number.isFinite(tNum) ? tNum : 93)));

    const patRaw = p.pattern ?? "spiral";
    const patName = String(patRaw).toLowerCase();
    const patWire =
      patRaw === 0 || patName === "center" || patName === "centered"
        ? 0
        : patRaw === 1 || patName === "circular" || patName === "ring" || patName === "river"
          ? 1
          : 2;

    let vibWire = 0;
    if (!shakeLocked) {
      if (p.agitation === "before" || p.agitation === 1) vibWire = 1;
      else if (p.agitation === "both" || p.agitation === 3) vibWire = 3;
      else if (p.agitation === true || p.agitation === "after" || p.agitation === 2) vibWire = 2;
    }

    const pauseSec = Math.max(0, Math.min(59, Math.round(Number(p.pauseS) || 0)));
    const negPause = (256 - pauseSec) & 0xff;
    const flowRaw = Number(p.flowRateMls) || 3.0;
    const flowWire = Math.max(30, Math.min(35, Math.round(flowRaw * 10))) & 0xff;
    const pourRpm = pi === 0 && patWire !== 0 ? rpmWire : 0x00;

    if (vol > 127) {
      const fullChunks = Math.floor(vol / 127);
      const rem = vol % 127;
      for (let ci = 0; ci < fullChunks; ci++) {
        parts.push(127, tWire, patWire, vibWire);
      }
      if (rem > 0) {
        parts.push(rem & 0xff, tWire, patWire, vibWire);
      }
    } else {
      parts.push(vol & 0xff, tWire, patWire, vibWire);
    }
    parts.push(negPause, 0x00, pourRpm, flowWire);
  }

  const blob = new Uint8Array(1 + parts.length + 2);
  blob[0] = parts.length & 0xff;
  for (let bi = 0; bi < parts.length; bi++) {
    blob[1 + bi] = parts[bi]! & 0xff;
  }
  blob[1 + parts.length] = grindWire;
  blob[2 + parts.length] = ratioX10;

  return {
    blob,
    doseG,
    preGround,
    grindByte: grindWire,
    rpmByte: rpmWire,
    ratioX10,
    totalMl,
    vessel,
    recipeCmd: preGround ? XBLOOM_CMD.RECIPE_NO_GRIND : XBLOOM_CMD.RECIPE_GRIND,
  };
}

export function buildXBloomLoadFrames(
  profile: XBloomRecipeProfile,
  opts?: XBloomEncodeOptions,
): XBloomLoadBundle {
  const meta = encodeXBloomRecipeBlob(profile, opts);
  const useOmniCupRange = meta.vessel === "omni2" && meta.doseG <= 18;
  const cupMax = useOmniCupRange ? 110.0 : 200.0;
  const cupMin = useOmniCupRange ? 90.0 : 80.0;

  const frames: XBloomLoadFrame[] = [
    {
      name: "handshake",
      code: XBLOOM_CMD.HANDSHAKE,
      frame: encodeXBloomWireFrame(XBLOOM_CMD.HANDSHAKE, [185, 1]),
    },
    {
      name: "bypass_dose",
      code: XBLOOM_CMD.BYPASS_DOSE,
      frame: encodeXBloomWireFrame(XBLOOM_CMD.BYPASS_DOSE, [0, 0, meta.doseG]),
    },
    {
      name: "set_cup",
      code: XBLOOM_CMD.SET_CUP,
      frame: encodeXBloomWireFrame(XBLOOM_CMD.SET_CUP, [
        floatToUint32BitsLE(cupMax),
        floatToUint32BitsLE(cupMin),
      ]),
    },
    {
      name: "recipe",
      code: meta.recipeCmd,
      frame: encodeXBloomWireFrame(meta.recipeCmd, meta.blob),
    },
  ];

  return { frames, meta };
}

/**
 * Slices any BLE command frame into standalone <=20B ArrayBuffer-backed chunks
 * (byteOffset === 0) so un-negotiated 23B ATT MTU stacks never truncate 24B+ frames.
 */
export function splitFrameIntoMtuChunks(
  frame: Uint8Array,
  maxChunkBytes = 20,
): readonly Uint8Array[] {
  const clean = toStandaloneU8(frame);
  if (clean.length === 0) return [];
  const step = Math.max(1, Math.floor(maxChunkBytes));
  const chunks: Uint8Array[] = [];
  for (let off = 0; off < clean.length; off += step) {
    const end = Math.min(clean.length, off + step);
    const copy = new Uint8Array(end - off);
    copy.set(clean.subarray(off, end));
    chunks.push(copy);
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// 3. Telemetry Decoder & 1024 B MTU Stream Assembler
// ---------------------------------------------------------------------------

function decodeAsciiField(u8: Uint8Array, start: number, end: number): string | null {
  if (u8.length < end) return null;
  let out = "";
  for (let i = start; i < end; i++) {
    const ch = u8[i]!;
    if (ch === 0) break;
    if (ch < 32 || ch >= 127) return null;
    out += String.fromCharCode(ch);
  }
  const trimmed = out.trim();
  return trimmed || null;
}

export function decodeXBloomFrame(input: Uint8Array): XBloomTelemetryFrame | null {
  const b = toStandaloneU8(input);
  if (b.length < 6 || b[0] !== 0x58) return null;

  // Legacy xBloom Original 0x58 0x42 + CRC16-MODBUS frame
  if (b[1] === 0x42) {
    const opcode = b[2]!;
    const payloadLen = b[3]!;
    if (b.length < 4 + payloadLen + 2) return null;
    const crc = crc16Modbus(b.subarray(0, 4 + payloadLen));
    const checksumValid = b[4 + payloadLen] === crc[0] && b[5 + payloadLen] === crc[1];
    if (!checksumValid) return null;

    const stageMap: Record<number, XBloomStage> = {
      0: "idle",
      1: "grinding",
      2: "blooming",
      3: "pouring",
      4: "draining",
      5: "done",
    };
    const stageCode = payloadLen >= 1 ? b[4]! : 0;
    const tempC = payloadLen >= 2 ? b[5]! : null;
    const weightG =
      payloadLen >= 4 ? cleanZero(Number((((b[6]! << 8) | b[7]!) / 10).toFixed(1))) : null;
    const pourIndex = payloadLen >= 5 ? b[8]! : 0;

    return {
      packetType: "telemetry",
      cmd: opcode,
      opcode,
      stage: stageMap[stageCode] ?? "active",
      tempC,
      weightG,
      waterMl: null,
      pourIndex,
      activity: null,
      module: null,
      waterEnough: null,
      fwVersion: null,
      serial: null,
      hwModel: null,
      grindSizeCurrent: null,
      grindRpmCurrent: null,
      ratioCurrent: null,
      scannedPodId: null,
      mode: null,
      refusal: null,
      refusalCode: null,
      refusalMessage: null,
      takenOnResend: false,
      checksumValid: true,
    };
  }

  // Hardware-verified xBloom Studio / Original frame (`58 02 07 ...` / `58 01 ...` + CRC16-Kermit)
  if (b[1] === 0x02 || b[1] === 0x01) {
    if (b.length < 10) return null;
    const bodyEnd = b.length - 2;
    const kCrc = crc16Kermit(b.subarray(0, bodyEnd));
    const mCrc = crc16Modbus(b.subarray(0, bodyEnd));
    const ck0 = b[bodyEnd]!;
    const ck1 = b[bodyEnd + 1]!;
    const crcOk =
      (ck0 === kCrc[0] && ck1 === kCrc[1]) ||
      (ck1 === kCrc[0] && ck0 === kCrc[1]) ||
      (ck0 === mCrc[0] && ck1 === mCrc[1]);
    if (!crcOk) return null;

    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const cmdCode = dv.getUint16(3, true);

    if (b[1] === 0x01) {
      return {
        packetType: "ack",
        cmd: cmdCode,
        opcode: b[3]!,
        stage: "active",
        tempC: null,
        weightG: null,
        waterMl: null,
        pourIndex: null,
        activity: null,
        module: null,
        waterEnough: null,
        fwVersion: null,
        serial: null,
        hwModel: null,
        grindSizeCurrent: null,
        mode: null,
        refusal: null,
        refusalCode: null,
        refusalMessage: null,
        takenOnResend: false,
        checksumValid: true,
      };
    }

    const hasStandardHeader = b.length >= 12 && b[2] === 0x07;
    const payload = hasStandardHeader ? b.subarray(10, bodyEnd) : new Uint8Array(0);
    const payloadDv =
      payload.length > 0
        ? new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
        : null;

    let refusal: XBloomRefusalKind | null = null;
    let refusalCode: number | null = null;
    let refusalMessage: string | null = null;

    if (payload.length >= 16) {
      const rawErr = ((payload[12]! << 16) | (payload[13]! << 8) | payload[14]!) >>> 0;
      if (rawErr !== 0) {
        refusalCode = rawErr;
        for (const [mask, kind, message] of XBLOOM_REFUSAL_MASKS) {
          if ((rawErr & mask) !== 0) {
            refusal = kind;
            refusalMessage = message;
            break;
          }
        }
        if (!refusal) {
          refusal = "machine_busy";
          refusalMessage = "xBloom is busy: wait until current task finishes.";
        }
      }
    }

    const base: XBloomTelemetryFrame = {
      packetType: "telemetry",
      cmd: cmdCode,
      opcode: b[3]!,
      statusMarker: b[9],
      stage: null,
      tempC: null,
      weightG: null,
      waterMl: null,
      pourIndex: null,
      activity: null,
      module: null,
      waterEnough: null,
      fwVersion: null,
      serial: null,
      hwModel: null,
      grindSizeCurrent: null,
      grindRpmCurrent: null,
      ratioCurrent: null,
      scannedPodId: null,
      mode: null,
      refusal,
      refusalCode,
      refusalMessage,
      takenOnResend: Boolean(
        refusalCode && ((refusalCode & 0x800000) !== 0 || (refusalCode & 0x200000) !== 0),
      ),
      checksumValid: true,
    };

    if ((cmdCode === 20501 || cmdCode === 10507) && payloadDv && payload.length >= 4) {
      const fw = payloadDv.getFloat32(0, true);
      return {
        ...base,
        packetType: "scale",
        weightG:
          Number.isFinite(fw) && fw >= -50 && fw <= 2000
            ? cleanZero(Number(Math.max(0, fw).toFixed(1)))
            : null,
      };
    }

    if (cmdCode === 40523 && payloadDv && payload.length >= 4) {
      const ml = payloadDv.getFloat32(0, true) / 1000;
      return {
        ...base,
        packetType: "water",
        waterMl:
          Number.isFinite(ml) && ml >= 0 && ml <= 2500
            ? cleanZero(Number(ml.toFixed(1)))
            : null,
      };
    }

    if (cmdCode === 40510 && payloadDv && payload.length >= 4) {
      return { ...base, pourIndex: payloadDv.getUint32(0, true), stage: "pouring" };
    }

    if (cmdCode === 8023 && payloadDv && payload.length >= 4) {
      const act = payload[0]!;
      let stage: XBloomStage | null = null;
      let mod: XBloomModule | null = null;
      let statusRefusal: XBloomRefusalKind | null = refusal;
      let statusRefusalMsg: string | null = refusalMessage;
      let waterEnough: boolean | null = null;
      if (act === 0x01) {
        stage = "idle";
        mod = "home";
      } else if (act === 0x02) {
        mod = "grinder";
      } else if (act === 0x03) {
        mod = "brewer";
      } else if (act === 0x04 || act === 0x05) {
        mod = "scale";
      } else if (act === 0x0c) {
        stage = "error";
        waterEnough = false;
        statusRefusal = "no_water";
        statusRefusalMsg = "Water tank is low: refill water tank first.";
      } else if (act === 0x0f) {
        stage = "error";
        statusRefusal = "no_beans";
        statusRefusalMsg = "xBloom hopper has no beans: add beans or switch to Pre-Ground.";
      } else if (act === 0x10 || act === 0x23 || act === 0x3b) {
        stage = "pouring";
      } else if (act === 0x1d) {
        stage = "idle";
      } else if (act === 0x1e) {
        stage = "armed";
      } else if (act === 0x1f) {
        stage = "paused";
      } else if (act === 0x22) {
        stage = "grinding";
      } else if (act === 0x24) {
        stage = "done";
      } else if (act === 0x41) {
        mod = "auto";
      }
      return {
        ...base,
        activity: act,
        stage,
        module: mod,
        waterEnough,
        refusal: statusRefusal,
        refusalMessage: statusRefusalMsg,
      };
    }

    // BT-184: Machine-top physical ISO-15693 NFC card/xPod scan pushed over FFE2 (`NOTIFY_PODS` 40501 / 0x9E35)
    if (cmdCode === 40501 && payload.length > 0) {
      const podId = decodeAsciiField(payload, 0, payload.length);
      if (podId) {
        return {
          ...base,
          packetType: "telemetry",
          scannedPodId: podId,
        };
      }
    }

    // BT-184: Live machine knob / loaded-card parameter readback (`8105..8109`)
    if (cmdCode === 8105 && payloadDv && payload.length >= 4) {
      const g = payloadDv.getUint32(0, true);
      return {
        ...base,
        grindSizeCurrent: g >= 1 && g <= 80 ? g : null,
      };
    }
    if (cmdCode === 8106 && payloadDv && payload.length >= 4) {
      const rpm = payloadDv.getUint32(0, true);
      return {
        ...base,
        grindRpmCurrent: rpm >= 60 && rpm <= 120 ? rpm : null,
      };
    }
    if (cmdCode === 8108 && payloadDv && payload.length >= 4) {
      const rawKnob = payloadDv.getUint32(0, true);
      let tempC: number | null = null;
      if (rawKnob >= 39 && rawKnob <= 96) {
        tempC = rawKnob;
      } else if (rawKnob >= 103 && rawKnob <= 204) {
        tempC = Math.round((rawKnob - 32) / 1.8);
      }
      return {
        ...base,
        tempC,
      };
    }
    if (cmdCode === 8109 && payloadDv && payload.length >= 4) {
      const ratioRaw = payloadDv.getFloat32(0, true);
      return {
        ...base,
        ratioCurrent:
          Number.isFinite(ratioRaw) && ratioRaw >= 5 && ratioRaw <= 25
            ? Number(ratioRaw.toFixed(1))
            : null,
      };
    }

    if (cmdCode === 40521 && payload.length >= 35) {
      const serial = decodeAsciiField(payload, 0, 13);
      const hwModel = decodeAsciiField(payload, 13, 19);
      const rawFw = decodeAsciiField(payload, 19, 29);
      const fwVersion = rawFw && /\d/.test(rawFw) ? rawFw : null;
      const waterEnough = payload[33]! !== 0;
      const grindSizeCurrent =
        payload.length >= 38 && payload[37]! > 30 ? Math.max(1, payload[37]! - 30) : null;
      let mode: "auto" | "pro" | null = null;
      if (payload.length >= 55) {
        mode = bytesToHex(payload.subarray(51, 55)) === "91327856" ? "auto" : "pro";
      }
      return {
        ...base,
        packetType: "machine_info",
        serial,
        hwModel,
        fwVersion,
        waterEnough,
        grindSizeCurrent,
        mode,
      };
    }

    if (cmdCode === 40522) {
      const hasWater = payload.length >= 1 ? payload[0]! !== 0 : false;
      return {
        ...base,
        waterEnough: hasWater,
        stage: hasWater ? null : "error",
        refusal: hasWater ? null : "no_water",
        refusalMessage: hasWater ? null : "xBloom water tank is low: refill water tank.",
      };
    }

    if (cmdCode === 40517) {
      return {
        ...base,
        stage: "error",
        refusal: "no_beans",
        refusalMessage: "xBloom hopper has no beans: add beans or switch to Pre-Ground.",
      };
    }

    if (cmdCode === 8204) {
      return {
        ...base,
        stage: "error",
        refusal: "recipe_rejected",
        refusalMessage: "xBloom reported invalid dose/water ratio.",
      };
    }

    if (cmdCode === 8009) return { ...base, sleeping: true, stage: "idle" };
    if (cmdCode === 8011) return { ...base, sleeping: false };
    if (cmdCode === 9003 || cmdCode === 40506) return { ...base, stage: "grinding" };
    if (cmdCode === 40507 || cmdCode === 9005 || cmdCode === 40511) {
      return { ...base, stage: "pouring" };
    }
    if (cmdCode === 40515 || cmdCode === 9009 || cmdCode === 9010) {
      return { ...base, stage: "paused" };
    }
    if (cmdCode === 40516 || cmdCode === 9011) return { ...base, stage: "pouring" };
    if (cmdCode === 40512) return { ...base, stage: "done" };
    if (cmdCode === 40513) return { ...base, stage: "idle" };
    if (cmdCode === 9007) return { ...base, tared: true };
    if (cmdCode === XBLOOM_CMD.RECIPE_GRIND || cmdCode === XBLOOM_CMD.RECIPE_NO_GRIND) {
      return { ...base, packetType: "ack", stage: refusal ? "error" : "armed" };
    }
    if (cmdCode === XBLOOM_CMD.EXECUTE) {
      return { ...base, packetType: "ack", stage: refusal ? "error" : "grinding" };
    }
    if (cmdCode === XBLOOM_CMD.BREW_STOP) {
      return { ...base, packetType: "ack", stage: "idle" };
    }

    return { ...base, packetType: "ack" };
  }

  return null;
}

export interface XBloomStreamAssembler {
  push(chunk: Uint8Array): readonly XBloomTelemetryFrame[];
  reset(): void;
  bufferedBytes(): number;
}

export function createXBloomStreamAssembler(capacity = 1024): XBloomStreamAssembler {
  let buf = new Uint8Array(0);

  const append = (chunk: Uint8Array): void => {
    const next = new Uint8Array(buf.length + chunk.length);
    next.set(buf, 0);
    next.set(chunk, buf.length);
    buf = next.length > capacity ? next.slice(next.length - capacity) : next;
  };

  const consume = (count: number): void => {
    if (count <= 0) return;
    buf = count >= buf.length ? new Uint8Array(0) : buf.slice(count);
  };

  return {
    reset(): void {
      buf = new Uint8Array(0);
    },
    bufferedBytes(): number {
      return buf.length;
    },
    push(chunk: Uint8Array): readonly XBloomTelemetryFrame[] {
      const clean = toStandaloneU8(chunk);
      if (clean.length === 0) return [];
      if (buf.length === 0 && clean[0] === 0x58 && clean[1] === 0x42) {
        const direct = decodeXBloomFrame(clean);
        return direct ? [direct] : [];
      }
      append(clean);
      const out: XBloomTelemetryFrame[] = [];

      while (buf.length > 0) {
        let syncIdx = -1;
        for (let i = 0; i < buf.length; i++) {
          if (buf[i] === 0x58) {
            syncIdx = i;
            break;
          }
        }
        if (syncIdx < 0) {
          buf = new Uint8Array(0);
          break;
        }
        if (syncIdx > 0) {
          consume(syncIdx);
          continue;
        }
        if (buf.length < 2) break;

        if (buf[1] === 0x42) {
          if (buf.length < 6) break;
          const total42 = 4 + buf[3]! + 2;
          if (buf.length < total42) break;
          const parsed42 = decodeXBloomFrame(buf.subarray(0, total42));
          if (parsed42) {
            out.push(parsed42);
            consume(total42);
          } else {
            consume(1);
          }
          continue;
        }

        if (buf[1] === 0x02 || buf[1] === 0x01) {
          if (buf.length < 9) break;
          const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
          const declLen = dv.getUint32(5, true);
          if (declLen >= 12 && declLen <= capacity) {
            if (buf.length < declLen) break;
            const parsed = decodeXBloomFrame(buf.subarray(0, declLen));
            if (parsed) {
              out.push(parsed);
              consume(declLen);
            } else {
              consume(1);
            }
            continue;
          }
          consume(1);
          continue;
        }

        consume(1);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Serialized GATT Operation Mutex (`gattOpMutex`) & Multi-Service Discovery
// ---------------------------------------------------------------------------

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  const ms = Math.max(20, timeoutMs);
  let timerId: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timerId = setTimeout(() => {
        reject(new Error(`${label} timed out after ${ms}ms`));
      }, ms);
    }),
  ]).finally(() => {
    if (timerId !== null) clearTimeout(timerId);
  });
}

export interface GattOpQueue {
  enqueue<T>(fn: () => Promise<T>, timeoutMs?: number): Promise<T>;
  clear(): void;
  getMaxConcurrent(): number;
  pendingCount(): number;
}

export function createGattOpQueue(spacingMs = 40, defaultTimeoutMs = 5500): GattOpQueue {
  interface QueueEntry {
    fn: () => Promise<unknown>;
    timeoutMs: number;
    resolve: (value: unknown) => void;
    reject: (err: unknown) => void;
  }

  const queue: QueueEntry[] = [];
  let draining = false;
  let inFlight = 0;
  let maxConcurrent = 0;
  let lastDoneAt = 0;
  let epoch = 0;

  const drain = async (): Promise<void> => {
    if (draining) return;
    draining = true;
    const myEpoch = epoch;
    while (queue.length > 0 && myEpoch === epoch) {
      const entry = queue.shift()!;
      if (spacingMs > 0 && lastDoneAt > 0) {
        const wait = spacingMs - (Date.now() - lastDoneAt);
        if (wait > 0) {
          await waitMs(wait);
          if (myEpoch !== epoch) break;
        }
      }
      inFlight += 1;
      if (inFlight > maxConcurrent) maxConcurrent = inFlight;

      const opPromise = Promise.resolve().then(() => entry.fn());
      opPromise.catch(() => undefined);

      try {
        const result = await withTimeout(opPromise, entry.timeoutMs, "GATT operation");
        if (myEpoch !== epoch) break;
        inFlight -= 1;
        lastDoneAt = Date.now();
        entry.resolve(result);
      } catch (err) {
        if (myEpoch !== epoch) break;
        inFlight -= 1;
        lastDoneAt = Date.now();
        entry.reject(err);
      }
    }
    if (myEpoch === epoch) {
      draining = false;
    }
  };

  return {
    enqueue<T>(fn: () => Promise<T>, timeoutMs?: number): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        queue.push({
          fn,
          timeoutMs: timeoutMs ?? defaultTimeoutMs,
          resolve: resolve as (v: unknown) => void,
          reject,
        });
        void drain();
      });
    },
    clear(): void {
      epoch += 1;
      draining = false;
      inFlight = 0;
      while (queue.length > 0) {
        const dropped = queue.shift()!;
        dropped.reject(new Error("GATT operation queue cleared."));
      }
    },
    getMaxConcurrent(): number {
      return maxConcurrent;
    },
    pendingCount(): number {
      return queue.length + inFlight;
    },
  };
}

export function discoverXBloomGattProfile(
  services: readonly XBloomGattServiceInfo[],
): XBloomDiscoveredProfile | null {
  let writeServiceUuid: string | null = null;
  let writeUuid: string | null = null;
  let notifyServiceUuid: string | null = null;
  let notifyUuid: string | null = null;
  let readProbeServiceUuid: string | null = null;
  let readProbeUuid: string | null = null;
  let altWriteServiceUuid: string | null = null;
  let altWriteUuid: string | null = null;

  for (const svc of services) {
    const su = normalizeUuid(svc.uuid);
    if (!su || /^0000180[01af]-/.test(su) || su === XBLOOM_UUID.OTA_SVC) continue;

    for (const ch of svc.characteristics) {
      const cu = normalizeUuid(ch.uuid);
      const props = ch.properties ?? {};
      const isFfe1 =
        cu === XBLOOM_UUID.VENDOR_WRITE_FFE1 ||
        cu === XBLOOM_UUID.SHORT_WRITE_FFE1 ||
        cu.includes("ffe1");
      const isFfe2 =
        cu === XBLOOM_UUID.VENDOR_NOTIFY_FFE2 ||
        cu === XBLOOM_UUID.SHORT_NOTIFY_FFE2 ||
        cu.includes("ffe2");
      const isFfe3 =
        cu === XBLOOM_UUID.VENDOR_AUX_FFE3 ||
        cu === XBLOOM_UUID.SHORT_AUX_FFE3 ||
        cu.includes("ffe3");

      if (isFfe1 && !writeUuid) {
        writeServiceUuid = su;
        writeUuid = cu;
      } else if (isFfe2 && !notifyUuid) {
        notifyServiceUuid = su;
        notifyUuid = cu;
      } else if (isFfe3) {
        if (!readProbeUuid && (props.read === true || props.read === undefined)) {
          readProbeServiceUuid = su;
          readProbeUuid = cu;
        }
        if (!altWriteUuid && (props.writeWithoutResponse || props.write)) {
          altWriteServiceUuid = su;
          altWriteUuid = cu;
        }
      }
    }
  }

  // Fallback for custom bridge exposing generic writable/notifiable chars on an xBloom service
  if (!writeUuid) {
    for (const svc of services) {
      const su = normalizeUuid(svc.uuid);
      if (!su || /^0000180[01af]-/.test(su) || su === XBLOOM_UUID.OTA_SVC) continue;
      for (const ch of svc.characteristics) {
        const cu = normalizeUuid(ch.uuid);
        const props = ch.properties ?? {};
        if (!writeUuid && (props.writeWithoutResponse || props.write)) {
          writeServiceUuid = su;
          writeUuid = cu;
        } else if (!notifyUuid && (props.notify || props.indicate)) {
          notifyServiceUuid = su;
          notifyUuid = cu;
        }
      }
    }
  }

  // Fallback ATT read probe on Device Information 0x2A26
  if (!readProbeUuid) {
    const devInfo = services.find((s) => normalizeUuid(s.uuid) === XBLOOM_UUID.DEVICE_INFO_SVC);
    if (devInfo) {
      readProbeServiceUuid = XBLOOM_UUID.DEVICE_INFO_SVC;
      readProbeUuid = XBLOOM_UUID.FIRMWARE_REV_CHAR;
    }
  }

  if (!writeServiceUuid || !writeUuid) return null;
  return {
    writeServiceUuid,
    writeUuid,
    notifyServiceUuid,
    notifyUuid,
    readProbeServiceUuid,
    readProbeUuid,
    altWriteServiceUuid,
    altWriteUuid,
  };
}

// ---------------------------------------------------------------------------
// 5. Real W3C Web Bluetooth Transport (navigator.bluetooth)
// ---------------------------------------------------------------------------

interface WebBleCharLike {
  readonly uuid: string;
  readonly properties?: XBloomGattCharacteristicProps;
  readonly value?: DataView | null;
  readValue?: () => Promise<DataView>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
  startNotifications?: () => Promise<WebBleCharLike>;
  stopNotifications?: () => Promise<WebBleCharLike>;
  addEventListener: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener: (type: string, listener: (ev: Event) => void) => void;
}

interface WebBleServiceLike {
  readonly uuid: string;
  getCharacteristics?: () => Promise<readonly WebBleCharLike[]>;
  getCharacteristic?: (uuid: string) => Promise<WebBleCharLike>;
}

interface WebBleGattServerLike {
  readonly connected: boolean;
  connect: () => Promise<WebBleGattServerLike>;
  disconnect: () => void;
  getPrimaryServices?: () => Promise<readonly WebBleServiceLike[]>;
  getPrimaryService: (uuid: string) => Promise<WebBleServiceLike>;
}

interface WebBleDeviceLike {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: WebBleGattServerLike;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface WebBluetoothApiLike {
  requestDevice: (options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }) => Promise<WebBleDeviceLike>;
}

function getWebBluetoothApi(): WebBluetoothApiLike | null {
  const nav = globalThis.navigator as { bluetooth?: WebBluetoothApiLike } | undefined;
  return nav?.bluetooth && typeof nav.bluetooth.requestDevice === "function"
    ? nav.bluetooth
    : null;
}

export function createWebBluetoothXBloomTransport(): XBloomBleTransport {
  return {
    kind: "web-bluetooth",
    isSupported(): boolean {
      return getWebBluetoothApi() !== null;
    },
    isAndroid(): boolean {
      const ua = globalThis.navigator?.userAgent ?? "";
      return /android/i.test(ua);
    },
    async requestDevice(opts): Promise<XBloomTransportDevice> {
      const bt = getWebBluetoothApi();
      if (!bt) {
        throw new Error("Web Bluetooth is not supported in this browser.");
      }
      const optionalServices = [...XBLOOM_OPTIONAL_SERVICES];
      const dev = opts?.acceptAllDevices
        ? await bt.requestDevice({ acceptAllDevices: true, optionalServices })
        : await bt.requestDevice({
            filters: [
              { namePrefix: "XBLOOM" },
              { namePrefix: "xBloom" },
              { namePrefix: "XBloom" },
              { namePrefix: "TBDx" },
              { namePrefix: "J15" },
              { namePrefix: "J20" },
              { services: [XBLOOM_UUID.PRIMARY_SVC] },
              { services: [XBLOOM_UUID.SIG_E0FF_SVC] },
              { services: [XBLOOM_UUID.SHORT_FFE0_SVC] },
            ],
            optionalServices,
          });
      return {
        deviceId: dev.id,
        name: dev.name || "xBloom",
        raw: dev,
      };
    },
    async connectGatt(device, onDisconnect): Promise<XBloomGattLink> {
      const rawDev = device.raw as WebBleDeviceLike | undefined;
      if (!rawDev?.gatt) {
        throw new Error("Selected Bluetooth device does not expose a GATT server.");
      }

      const isAndroid = /android/i.test(globalThis.navigator?.userAgent ?? "");
      const queue = createGattOpQueue(40, 10_000);
      const charCache = new Map<string, WebBleCharLike>();
      const activeNotifyCleanups: Array<(stopRemote: boolean) => void> = [];
      let wedged = false;
      let suppressDisconnect = false;
      let server = await rawDev.gatt.connect();
      // BT-184 & BT-197: Universal post-connect LL/MTU settle (450ms Android, 350ms desktop)
      await waitMs(isAndroid ? 450 : 350);

      const handleDisconnect = (): void => {
        charCache.clear();
        queue.clear();
        if (suppressDisconnect) return;
        onDisconnect();
      };
      rawDev.addEventListener("gattserverdisconnected", handleDisconnect);

      const resolveChar = async (
        serviceUuid: string,
        charUuid: string,
      ): Promise<{ readonly char: WebBleCharLike; readonly wasCached: boolean }> => {
        const key = `${normalizeUuid(serviceUuid)}|${normalizeUuid(charUuid)}`;
        const cached = charCache.get(key);
        if (cached) return { char: cached, wasCached: true };
        const svc = await server.getPrimaryService(normalizeUuid(serviceUuid));
        if (typeof svc.getCharacteristic !== "function") {
          throw new Error(`GATT service ${shortUuid(serviceUuid)} cannot resolve characteristic.`);
        }
        const ch = await svc.getCharacteristic(normalizeUuid(charUuid));
        charCache.set(key, ch);
        return { char: ch, wasCached: false };
      };

      const clearListeners = (stopRemote: boolean): void => {
        while (activeNotifyCleanups.length > 0) {
          const fn = activeNotifyCleanups.pop();
          try {
            fn?.(stopRemote);
          } catch {
            // Ignore cleanup failure on disconnected characteristic
          }
        }
      };

      return {
        deviceId: rawDev.id,
        name: rawDev.name || device.name,
        isConnected(): boolean {
          return Boolean(server?.connected);
        },
        isWedged(): boolean {
          return wedged;
        },
        async discoverServices(candidateUuids): Promise<readonly XBloomGattServiceInfo[]> {
          return queue.enqueue(async () => {
            const inspectService = async (
              svc: WebBleServiceLike,
            ): Promise<XBloomGattServiceInfo> => {
              const su = normalizeUuid(svc.uuid);
              const chars: XBloomGattCharacteristicInfo[] = [];
              if (typeof svc.getCharacteristics === "function") {
                try {
                  const list = await svc.getCharacteristics();
                  for (const c of list) {
                    const cu = normalizeUuid(c.uuid);
                    charCache.set(`${su}|${cu}`, c);
                    chars.push({ uuid: cu, properties: c.properties });
                  }
                } catch {
                  // Probe known xBloom UUIDs individually if enumeration restricted
                }
              }
              if (chars.length === 0 && typeof svc.getCharacteristic === "function") {
                for (const cuCand of [
                  XBLOOM_UUID.VENDOR_WRITE_FFE1,
                  XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
                  XBLOOM_UUID.VENDOR_AUX_FFE3,
                  XBLOOM_UUID.SHORT_WRITE_FFE1,
                  XBLOOM_UUID.SHORT_NOTIFY_FFE2,
                  XBLOOM_UUID.SHORT_AUX_FFE3,
                ]) {
                  try {
                    const c = await svc.getCharacteristic(cuCand);
                    const cu = normalizeUuid(c.uuid);
                    charCache.set(`${su}|${cu}`, c);
                    chars.push({ uuid: cu, properties: c.properties });
                  } catch {
                    // Characteristic not present on this service
                  }
                }
              }
              return { uuid: su, characteristics: chars };
            };

            const hasFfe1 = (info: XBloomGattServiceInfo): boolean =>
              info.characteristics.some((c) => c.uuid.includes("ffe1"));

            // BT-184: Targeted single-service 0xE0FF discovery FIRST! Avoids the 15-request
            // getPrimaryServices() + 11-UUID GATT storm that wedges FFE2 CCCD on XBLOOM Studio.
            try {
              const primarySvc = await server.getPrimaryService(XBLOOM_UUID.PRIMARY_SVC);
              const primaryInfo = await inspectService(primarySvc);
              if (hasFfe1(primaryInfo)) {
                return [primaryInfo];
              }
            } catch {
              // Fall through to short FFE0 / full fallback discovery
            }

            try {
              const shortSvc = await server.getPrimaryService(XBLOOM_UUID.SHORT_FFE0_SVC);
              const shortInfo = await inspectService(shortSvc);
              if (hasFfe1(shortInfo)) {
                return [shortInfo];
              }
            } catch {
              // Fall through to full enumeration
            }

            const discovered: XBloomGattServiceInfo[] = [];
            const seen = new Set<string>();
            const rawServices: WebBleServiceLike[] = [];

            if (typeof server.getPrimaryServices === "function") {
              try {
                rawServices.push(...(await server.getPrimaryServices()));
              } catch {
                // Fall back to explicit per-service probes below
              }
            }
            for (const cand of candidateUuids) {
              const nu = normalizeUuid(cand);
              if (rawServices.some((s) => normalizeUuid(s.uuid) === nu)) continue;
              try {
                rawServices.push(await server.getPrimaryService(nu));
              } catch {
                // Service absent on this peripheral
              }
            }

            for (const svc of rawServices) {
              const su = normalizeUuid(svc.uuid);
              if (seen.has(su)) continue;
              seen.add(su);
              if (su === XBLOOM_UUID.OTA_SVC) continue;
              discovered.push(await inspectService(svc));
            }
            return discovered;
          }, 10_000);
        },
        getCharacteristicProperties(serviceUuid, charUuid): XBloomGattCharacteristicProps | null {
          const ch = charCache.get(`${normalizeUuid(serviceUuid)}|${normalizeUuid(charUuid)}`);
          return ch?.properties ?? null;
        },
        async startNotifications(serviceUuid, charUuid, onBytes, opts): Promise<void> {
          const tmo = opts?.timeoutMs ?? 10_000;
          await queue.enqueue(async () => {
            const { char: ch, wasCached } = await resolveChar(serviceUuid, charUuid);
            if (!wasCached && isAndroid) {
              await waitMs(220);
            }
            const listener = (ev: Event): void => {
              const target = ev.target as WebBleCharLike | null;
              const dv = target?.value;
              if (!dv || dv.byteLength === 0) return;
              onBytes(toStandaloneU8(dv));
            };
            ch.addEventListener("characteristicvaluechanged", listener);
            activeNotifyCleanups.push((stopRemote: boolean) => {
              ch.removeEventListener("characteristicvaluechanged", listener);
              if (stopRemote && !wedged) {
                void ch.stopNotifications?.().catch(() => undefined);
              }
            });
            try {
              if (typeof ch.startNotifications !== "function") {
                throw new Error(`Characteristic ${shortUuid(charUuid)} does not support notify.`);
              }
              await ch.startNotifications();
            } catch (err) {
              wedged = true;
              throw err;
            }
          }, tmo);
        },
        async read(serviceUuid, charUuid, opts): Promise<Uint8Array> {
          const tmo = opts?.timeoutMs ?? 4500;
          return queue.enqueue(async () => {
            const { char: ch } = await resolveChar(serviceUuid, charUuid);
            if (typeof ch.readValue !== "function") {
              throw new Error(`Characteristic ${shortUuid(charUuid)} is not readable.`);
            }
            const dv = await ch.readValue();
            return toStandaloneU8(dv);
          }, tmo);
        },
        async write(serviceUuid, charUuid, bytes, opts): Promise<boolean> {
          const clean = toStandaloneU8(bytes);
          const payload = clean.buffer as ArrayBuffer;
          const tmo = opts.timeoutMs ?? 5500;
          return queue.enqueue(async () => {
            const { char: ch } = await resolveChar(serviceUuid, charUuid);
            try {
              if (opts.withoutResponse) {
                if (typeof ch.writeValueWithoutResponse === "function") {
                  await ch.writeValueWithoutResponse(payload);
                  return true;
                }
                if (typeof ch.writeValue === "function") {
                  await ch.writeValue(payload);
                  return true;
                }
                throw new Error(`Characteristic ${shortUuid(charUuid)} lacks writeWithoutResponse.`);
              }
              if (typeof ch.writeValueWithResponse === "function") {
                await ch.writeValueWithResponse(payload);
                return true;
              }
              if (typeof ch.writeValue === "function") {
                await ch.writeValue(payload);
                return true;
              }
              throw new Error(`Characteristic ${shortUuid(charUuid)} lacks writeWithResponse.`);
            } catch (err) {
              if (/timed out|in progress|already in use/i.test(String(err))) {
                wedged = true;
              }
              throw err;
            }
          }, tmo);
        },
        async resetConnection(opts): Promise<void> {
          suppressDisconnect = true;
          try {
            // BT-197: NEVER call stopNotifications() when resetting or wedged!
            clearListeners(false);
            charCache.clear();
            queue.clear();

            const waitDisconnected = new Promise<void>((resolve) => {
              if (!server?.connected) {
                resolve();
                return;
              }
              let done = false;
              const finish = (): void => {
                if (done) return;
                done = true;
                clearTimeout(tid);
                rawDev.removeEventListener("gattserverdisconnected", finish);
                resolve();
              };
              const tid = setTimeout(finish, 1200);
              rawDev.addEventListener("gattserverdisconnected", finish);
            });

            try {
              server.disconnect();
            } catch {
              // Ignore already-closed server
            }
            await waitDisconnected;

            const settleMs = opts?.settleMs ?? (isAndroid ? 1800 : 700);
            await waitMs(settleMs);
            server = await rawDev.gatt!.connect();
            // BT-184 & BT-197: Post-reconnect LL/MTU settle (450ms Android, 350ms desktop; scaled down for fast tests)
            const postReconnectMs =
              opts?.settleMs !== undefined && opts.settleMs < 200
                ? Math.min(opts.settleMs, 25)
                : isAndroid
                  ? 450
                  : 350;
            await waitMs(postReconnectMs);
            wedged = false;
          } finally {
            suppressDisconnect = false;
          }
        },
        async disconnect(): Promise<void> {
          rawDev.removeEventListener("gattserverdisconnected", handleDisconnect);
          clearListeners(!wedged);
          charCache.clear();
          queue.clear();
          try {
            server.disconnect();
          } catch {
            // Ignore already-closed server
          }
          wedged = false;
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// 5b. Native Capacitor Android Kotlin Transport (`XBloomNative`, TRANSPORT_LE + MTU 185)
// ---------------------------------------------------------------------------

function createCapacitorNativeXBloomTransport(
  plugin: XBloomNativePluginLike,
): XBloomBleTransport {
  return {
    kind: "capacitor-native",
    isSupported(): boolean {
      return typeof plugin.connect === "function" && typeof plugin.writeFrame === "function";
    },
    isAndroid(): boolean {
      return true;
    },
    async requestDevice(): Promise<XBloomTransportDevice> {
      return {
        deviceId: "xbloom-native",
        name: "XBLOOM",
        raw: plugin,
      };
    },
    async connectGatt(device, onDisconnect): Promise<XBloomGattLink> {
      let connected = false;
      let notifyCallback: ((chunk: Uint8Array) => void) | null = null;
      const listenerHandles: XBloomNativePluginListenerHandle[] = [];

      const removeListeners = async (): Promise<void> => {
        while (listenerHandles.length > 0) {
          const h = listenerHandles.pop();
          try {
            await h?.remove();
          } catch {
            // Ignore already-removed native listener
          }
        }
      };

      const notifyHandle = await Promise.resolve(
        plugin.addListener("xbloomNotify", (payload) => {
          const hex = typeof payload?.hex === "string" ? payload.hex : "";
          if (!hex || !notifyCallback) return;
          const bytes = hexToBytes(hex);
          if (bytes.length > 0) notifyCallback(bytes);
        }),
      );
      listenerHandles.push(notifyHandle);

      const stateHandle = await Promise.resolve(
        plugin.addListener("xbloomState", (payload) => {
          const st = String(payload?.state ?? "").toUpperCase();
          if (connected && (st === "DISCONNECTED" || st === "ERROR")) {
            connected = false;
            onDisconnect();
          }
        }),
      );
      listenerHandles.push(stateHandle);

      const res = await plugin.connect({ timeoutMs: 12_000 });
      if (!res || res.ok === false || res.connected === false) {
        await removeListeners();
        throw new Error(res?.error || "Native Android BLE connection to xBloom failed.");
      }
      connected = true;

      return {
        deviceId: res.deviceId || device.deviceId,
        name: res.deviceName || device.name,
        isConnected(): boolean {
          return connected;
        },
        isWedged(): boolean {
          return false;
        },
        async discoverServices(): Promise<readonly XBloomGattServiceInfo[]> {
          return [
            {
              uuid: XBLOOM_UUID.PRIMARY_SVC,
              characteristics: [
                {
                  uuid: XBLOOM_UUID.VENDOR_WRITE_FFE1,
                  properties: { writeWithoutResponse: true },
                },
                {
                  uuid: XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
                  properties: { notify: true },
                },
              ],
            },
          ];
        },
        async startNotifications(_svc, _ch, onBytes): Promise<void> {
          notifyCallback = onBytes;
        },
        async read(): Promise<Uint8Array> {
          return new Uint8Array(0);
        },
        async write(_svc, _ch, bytes, opts): Promise<boolean> {
          const clean = toStandaloneU8(bytes);
          const wRes = await plugin.writeFrame({
            hex: bytesToHex(clean),
            waitAck: !opts.withoutResponse,
            timeoutMs: opts.timeoutMs ?? 3500,
          });
          if (wRes && wRes.ok === false) {
            throw new Error(wRes.error || "Native xBloom BLE frame write failed.");
          }
          return true;
        },
        async resetConnection(): Promise<void> {
          connected = false;
          try {
            await plugin.disconnect();
          } catch {
            // Ignore reset disconnect failure
          }
          const reconnectRes = await plugin.connect({ timeoutMs: 12_000 });
          if (!reconnectRes || reconnectRes.ok === false || reconnectRes.connected === false) {
            throw new Error(reconnectRes?.error || "Native Android BLE reconnect failed.");
          }
          connected = true;
        },
        async disconnect(): Promise<void> {
          connected = false;
          notifyCallback = null;
          await removeListeners();
          try {
            await plugin.disconnect();
          } catch {
            // Ignore disconnect cleanup error
          }
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// 6. High-Level xBloom BLE Client (Retry, Un-Wedge, ATT Probe & Diagnostics)
// ---------------------------------------------------------------------------

const DEFAULT_TIMINGS: XBloomBleTimings = {
  notifyStartMs: 6000,
  notifyRetryMs: 4000,
  notifySettleMs: 300,
  postConnectSettleMs: 350,
  postStatusSettleMs: 1200,
  firstWriteMs: 5500,
  steadyWriteMs: 5500,
  probeReadMs: 4500,
  probeWithRespMs: 6000,
  resetSettleMs: 700,
  postDiscoverySettleMs: 150,
  chunkGapMs: 35,
  retryBackoffMs: [0, 550, 1100],
  echoTimeoutMs: 2200,
  pacedStepDelayMs: 450,
  confirmWatchMs: 1400,
};

function computeRecipeSignature(
  profile: XBloomRecipeProfile,
  opts?: XBloomEncodeOptions,
): string {
  const bundle = buildXBloomLoadFrames(profile, opts);
  const recipeFrame = bundle.frames[bundle.frames.length - 1]!.frame;
  return `${bundle.meta.doseG}:${bundle.meta.recipeCmd}:${bytesToHex(recipeFrame)}`;
}

function isTransientOrWedgedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /timed out|in progress|already in use|busy|disconnected|networkerror|invalidstate|gatt/i.test(
    msg,
  );
}

function buildQuitModuleFrame(module: XBloomModule): Uint8Array {
  if (module === "grinder") return encodeXBloomWireFrame(XBLOOM_CMD.QUIT_GRINDER);
  if (module === "brewer") return encodeXBloomWireFrame(XBLOOM_CMD.QUIT_BREWER);
  if (module === "scale") return encodeXBloomWireFrame(XBLOOM_CMD.QUIT_SCALE);
  return encodeXBloomWireFrame(XBLOOM_CMD.QUIT_RECIPE);
}

export function createXBloomBleClient(options?: XBloomBleClientOptions): XBloomBleClient {
  const autoNativePlugin = !options?.transport ? getNativeXBloomPlugin() : null;
  const transport =
    options?.transport ??
    (autoNativePlugin && typeof autoNativePlugin.connect === "function"
      ? createCapacitorNativeXBloomTransport(autoNativePlugin)
      : createWebBluetoothXBloomTransport());
  const isAndroidHost = transport.isAndroid?.() ?? false;
  const timings: XBloomBleTimings = {
    ...DEFAULT_TIMINGS,
    ...(isAndroidHost && transport.kind === "web-bluetooth"
      ? {
          postDiscoverySettleMs: 600,
          resetSettleMs: 1800,
          postConnectSettleMs: 450,
        }
      : {}),
    ...options?.timings,
  };
  const maxDiagEntries = Math.max(16, options?.maxDiagEntries ?? 120);

  const stateListeners = new Set<(state: XBloomClientState) => void>();
  const telemetryListeners = new Set<(frame: XBloomTelemetryFrame) => void>();
  const diagLog: XBloomBleDiagnosticEntry[] = [];
  const seenNativeDiagLines = new Set<string>();
  let diagSeq = 0;

  interface ActiveSession {
    gatt: XBloomGattLink;
    profile: XBloomDiscoveredProfile;
    services: readonly XBloomGattServiceInfo[];
    notifyActive: boolean;
    writeMode: XBloomWriteMode;
    nativeDirect: boolean;
    nativeCleanup?: () => Promise<void>;
    aborted: boolean;
    statusQueriedAtMs: number;
    assembler: XBloomStreamAssembler;
    echoWaiters: Map<number, (frame: XBloomTelemetryFrame) => void>;
    opChain: Promise<unknown>;
  }

  let session: ActiveSession | null = null;
  let intentionalDisconnect = false;
  let disposed = false;

  let state: XBloomClientState = {
    supported: transport.isSupported(),
    connected: false,
    connecting: false,
    connectPhase: "",
    deviceId: "",
    deviceName: "",
    activeGattLabel: "",
    writeMode: "without-response",
    notifyMode: "none",
    handshakeOk: false,
    writeReady: false,
    recipeArmed: false,
    armedSignature: "",
    stage: "idle",
    module: "home",
    activity: null,
    pourIndex: null,
    weightG: null,
    waterMl: null,
    tempC: null,
    grindSizeCurrent: null,
    grindRpmCurrent: null,
    ratioCurrent: null,
    lastScannedPodId: "",
    fwVersion: "",
    serial: "",
    hwModel: "",
    waterOk: null,
    rxCount: 0,
    attProbeSummary: "",
    lastErrorCode: "",
    lastError: "",
  };

  const logDiag = (level: "info" | "warn" | "error", message: string): void => {
    diagSeq += 1;
    diagLog.push({ seq: diagSeq, timestampMs: Date.now(), level, message });
    if (diagLog.length > maxDiagEntries) {
      diagLog.splice(0, diagLog.length - maxDiagEntries);
    }
  };

  const syncNativeDiagLines = (lines: unknown): void => {
    if (!Array.isArray(lines)) return;
    for (const item of lines) {
      const text = String(item ?? "").trim();
      if (!text || seenNativeDiagLines.has(text)) continue;
      seenNativeDiagLines.add(text);
      const level: "info" | "warn" | "error" = /error|fail|status=133/i.test(text)
        ? "warn"
        : "info";
      logDiag(level, `[NativeBLE] ${text}`);
    }
  };

  const updateState = (patch: Partial<XBloomClientState>): void => {
    state = { ...state, ...patch };
    for (const cb of stateListeners) {
      cb(state);
    }
  };

  const runExclusive = <T>(sess: ActiveSession, fn: () => Promise<T>): Promise<T> => {
    const next = sess.opChain.then(fn, fn);
    sess.opChain = next.catch(() => undefined);
    return next;
  };

  const handleRxBytes = (sess: ActiveSession, chunk: Uint8Array): void => {
    if (sess.aborted || session !== sess) return;
    const frames = sess.assembler.push(chunk);
    updateState({
      rxCount: state.rxCount + 1,
      handshakeOk: true,
      writeReady: true,
    });

    for (const frame of frames) {
      const waiter = sess.echoWaiters.get(frame.cmd);
      if (waiter) {
        sess.echoWaiters.delete(frame.cmd);
        waiter(frame);
      }

      const patch: { -readonly [K in keyof XBloomClientState]?: XBloomClientState[K] } = {};
      if (frame.cmd === 8023 && frame.activity === 0x1f) {
        patch.stage =
          state.stage === "grinding" || state.stage === "pouring" ? "paused" : "armed";
      } else if (
        frame.cmd === 8023 &&
        frame.activity === 0x41 &&
        (state.stage === "grinding" || state.stage === "pouring")
      ) {
        patch.stage = "done";
      } else if (frame.stage) {
        patch.stage = frame.stage;
        if (frame.stage === "grinding" || frame.stage === "pouring" || frame.stage === "done") {
          patch.recipeArmed = false;
        }
        if (frame.stage !== "error") {
          patch.lastError = "";
          patch.lastErrorCode = "";
        }
      }
      if (frame.module) patch.module = frame.module;
      if (frame.activity !== null) patch.activity = frame.activity;
      if (frame.pourIndex !== null) patch.pourIndex = frame.pourIndex;
      if (frame.weightG !== null) patch.weightG = frame.weightG;
      if (frame.waterMl !== null) patch.waterMl = frame.waterMl;
      if (frame.tempC !== null) patch.tempC = frame.tempC;
      if (frame.grindSizeCurrent !== null) patch.grindSizeCurrent = frame.grindSizeCurrent;
      if (frame.grindRpmCurrent !== undefined && frame.grindRpmCurrent !== null) {
        patch.grindRpmCurrent = frame.grindRpmCurrent;
      }
      if (frame.ratioCurrent !== undefined && frame.ratioCurrent !== null) {
        patch.ratioCurrent = frame.ratioCurrent;
      }
      if (frame.scannedPodId) {
        patch.lastScannedPodId = frame.scannedPodId;
        logDiag("info", `Machine-top NFC card scanned: XID ${frame.scannedPodId}`);
      }
      if (frame.fwVersion) patch.fwVersion = frame.fwVersion;
      if (frame.serial) patch.serial = frame.serial;
      if (frame.hwModel) patch.hwModel = frame.hwModel;
      if (frame.waterEnough !== null) patch.waterOk = frame.waterEnough;
      if (frame.refusalMessage && (frame.stage === "error" || patch.stage === "error")) {
        patch.lastError = frame.refusalMessage;
        patch.lastErrorCode = "xbloom_refused";
      }

      if (Object.keys(patch).length > 0) {
        updateState(patch);
      }
      for (const cb of telemetryListeners) {
        cb(frame);
      }
    }
  };

  const writeRawChunked = async (
    sess: ActiveSession,
    frameBytes: Uint8Array,
    writeTimeoutMs: number,
  ): Promise<boolean> => {
    if (sess.aborted) throw new Error("xBloom Bluetooth session aborted.");
    const clean = toStandaloneU8(frameBytes);
    if (clean.length === 0) return true;

    // BT-197: Native Kotlin XBloomBleManager chunks at min(100, negotiatedMtu - 3) under gattOpMutex!
    if (sess.nativeDirect) {
      return sess.gatt.write(
        sess.profile.writeServiceUuid,
        sess.profile.writeUuid,
        clean,
        { withoutResponse: true, timeoutMs: Math.min(3500, writeTimeoutMs) },
      );
    }

    const chunks = splitFrameIntoMtuChunks(clean, 20);
    if (chunks.length === 0) return true;

    // BT-184: FFE1 ONLY supports ATT Write Command 0x52 (writeValueWithoutResponse) - NEVER 0x12!
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]!;
      const ok = await sess.gatt.write(
        sess.profile.writeServiceUuid,
        sess.profile.writeUuid,
        chunk,
        { withoutResponse: true, timeoutMs: writeTimeoutMs },
      );
      if (!ok) return false;
      if (i + 1 < chunks.length) {
        await waitMs(timings.chunkGapMs);
      }
    }
    return true;
  };

  const writeFrameConfirmed = async (
    sess: ActiveSession,
    stepName: string,
    frameBytes: Uint8Array,
    opts?: {
      timeoutMs?: number;
      writeTimeoutMs?: number;
      maxAttempts?: number;
      allowSilentAccept?: boolean;
      retriedHome?: boolean;
    },
  ): Promise<{ ok: boolean; echoed: boolean; reply?: XBloomTelemetryFrame }> => {
    const cmdCode =
      frameBytes.length >= 5 && frameBytes[0] === 0x58
        ? (frameBytes[3]! | (frameBytes[4]! << 8)) >>> 0
        : null;
    const writeTmo = opts?.writeTimeoutMs ?? timings.steadyWriteMs;

    if (!sess.notifyActive || cmdCode === null) {
      const wrote = await writeRawChunked(sess, frameBytes, writeTmo);
      if (!wrote) return { ok: false, echoed: false };
      await waitMs(timings.pacedStepDelayMs);
      return { ok: true, echoed: false };
    }

    const maxAttempts = opts?.maxAttempts ?? 2;
    const echoTmo = opts?.timeoutMs ?? timings.echoTimeoutMs;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const waitReply = new Promise<{ timedOut: boolean; reply: XBloomTelemetryFrame | null }>(
        (resolve) => {
          sess.echoWaiters.set(cmdCode, (replyFrame) => {
            if (timerId !== null) clearTimeout(timerId);
            resolve({ timedOut: false, reply: replyFrame });
          });
          timerId = setTimeout(() => {
            sess.echoWaiters.delete(cmdCode);
            resolve({ timedOut: true, reply: null });
          }, echoTmo);
        },
      );

      let wroteOk = false;
      try {
        wroteOk = await writeRawChunked(sess, frameBytes, writeTmo);
      } catch (err) {
        if (timerId !== null) clearTimeout(timerId);
        sess.echoWaiters.delete(cmdCode);
        throw err;
      }

      if (!wroteOk) {
        if (timerId !== null) clearTimeout(timerId);
        sess.echoWaiters.delete(cmdCode);
        return { ok: false, echoed: false };
      }

      const outcome = await waitReply;
      if (!outcome.timedOut && outcome.reply) {
        const rep = outcome.reply;
        if (!rep.refusal || (attempt > 1 && rep.takenOnResend)) {
          return { ok: true, echoed: true, reply: rep };
        }
        if (rep.refusal === "not_on_home_screen" && !opts?.retriedHome) {
          logDiag("warn", `${stepName}: xBloom not on Home screen, sending QUIT recovery`);
          await writeRawChunked(sess, buildQuitModuleFrame(state.module), writeTmo);
          await waitMs(Math.min(400, timings.pacedStepDelayMs));
          return writeFrameConfirmed(sess, stepName, frameBytes, {
            ...opts,
            retriedHome: true,
          });
        }
        const msg = rep.refusalMessage || `xBloom refused ${stepName} (${rep.refusal}).`;
        updateState({ lastErrorCode: "xbloom_refused", lastError: msg });
        throw new Error(msg);
      }
    }

    if (opts?.allowSilentAccept) {
      return { ok: true, echoed: false };
    }
    return { ok: false, echoed: false };
  };

  const disconnectInternal = async (markIntentional: boolean): Promise<void> => {
    const active = session;
    session = null;
    if (active) {
      if (markIntentional) intentionalDisconnect = true;
      active.aborted = true;
      active.echoWaiters.clear();
      try {
        await active.nativeCleanup?.();
      } catch {
        // Ignore native listener cleanup error
      }
      try {
        await active.gatt.disconnect();
      } catch {
        // Ignore disconnect cleanup error
      }
    }
    updateState({
      connected: false,
      connecting: false,
      connectPhase: "",
      handshakeOk: false,
      writeReady: false,
      notifyMode: "none",
      recipeArmed: false,
    });
  };

  const requireConnectedSession = (): ActiveSession => {
    if (!session || session.aborted || !state.connected) {
      throw new Error(state.lastError || "xBloom is not connected.");
    }
    return session;
  };

  return {
    isSupported(): boolean {
      return transport.isSupported();
    },
    getState(): XBloomClientState {
      return state;
    },
    subscribe(listener): () => void {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
    onTelemetry(listener): () => void {
      telemetryListeners.add(listener);
      return () => {
        telemetryListeners.delete(listener);
      };
    },
    async connect(opts): Promise<XBloomClientState> {
      if (disposed) throw new Error("xBloom BLE client has been disposed.");
      if (!transport.isSupported()) {
        const msg = "Web Bluetooth is not supported in this browser.";
        updateState({ lastErrorCode: "ble_unsupported", lastError: msg });
        throw new Error(msg);
      }

      await disconnectInternal(true);
      intentionalDisconnect = false;
      seenNativeDiagLines.clear();
      updateState({
        connecting: true,
        connectPhase:
          transport.kind === "capacitor-native"
            ? "Connecting via Native Android BLE (TRANSPORT_LE + MTU 185)..."
            : "Step 1/4: Selecting xBloom brewer...",
        lastErrorCode: "",
        lastError: "",
        attProbeSummary: "",
      });

      // BT-197: Native Capacitor Android Kotlin XBloomNative fast path (TRANSPORT_LE + MTU 185 + 8100/8022 in Kotlin)
      if (transport.kind === "capacitor-native") {
        const nativeDevice = await transport.requestDevice(opts);
        const plugin = nativeDevice.raw as XBloomNativePluginLike | undefined;
        if (!plugin || typeof plugin.connect !== "function") {
          const msg = "Native Android xBloom BLE plugin is unavailable.";
          updateState({ connecting: false, connectPhase: "", lastErrorCode: "ble_unsupported", lastError: msg });
          throw new Error(msg);
        }

        const nativeProfile: XBloomDiscoveredProfile = {
          writeServiceUuid: XBLOOM_UUID.PRIMARY_SVC,
          writeUuid: XBLOOM_UUID.VENDOR_WRITE_FFE1,
          notifyServiceUuid: XBLOOM_UUID.PRIMARY_SVC,
          notifyUuid: XBLOOM_UUID.VENDOR_NOTIFY_FFE2,
          readProbeServiceUuid: null,
          readProbeUuid: null,
          altWriteServiceUuid: null,
          altWriteUuid: null,
        };

        const nativeHandles: XBloomNativePluginListenerHandle[] = [];
        const cleanupNative = async (): Promise<void> => {
          while (nativeHandles.length > 0) {
            const h = nativeHandles.pop();
            try {
              await h?.remove();
            } catch {
              // Ignore listener cleanup errors
            }
          }
        };

        let activeNativeSess: ActiveSession | null = null;
        const pendingNotifyChunks: Uint8Array[] = [];
        try {
          const notifyHandle = await Promise.resolve(
            plugin.addListener("xbloomNotify", (payload) => {
              const hex = typeof payload?.hex === "string" ? payload.hex : "";
              if (!hex) return;
              const bytes = hexToBytes(hex);
              if (bytes.length === 0) return;
              if (!activeNativeSess) {
                pendingNotifyChunks.push(bytes);
                return;
              }
              handleRxBytes(activeNativeSess, bytes);
            }),
          );
          nativeHandles.push(notifyHandle);

          const stateHandle = await Promise.resolve(
            plugin.addListener("xbloomState", (payload) => {
              syncNativeDiagLines(payload?.diagLog);
              const st = String(payload?.state ?? "").toUpperCase();
              if (
                activeNativeSess &&
                session === activeNativeSess &&
                !intentionalDisconnect &&
                (st === "DISCONNECTED" || st === "ERROR")
              ) {
                session = null;
                logDiag("warn", `Native BLE state changed to ${st}`);
                updateState({
                  connected: false,
                  connecting: false,
                  connectPhase: "",
                  handshakeOk: false,
                  writeReady: false,
                  notifyMode: "none",
                  recipeArmed: false,
                  ...(st === "ERROR" && typeof payload?.error === "string"
                    ? { lastErrorCode: "gatt_connect_failed", lastError: payload.error }
                    : {}),
                });
              }
            }),
          );
          nativeHandles.push(stateHandle);

          logDiag("info", "1/2 Scanning & connecting xBloom via Native Kotlin TRANSPORT_LE");
          const res = await plugin.connect({ timeoutMs: 12_000 });
          syncNativeDiagLines(res?.diagLog);
          if (!res || res.ok === false || res.connected === false) {
            throw new Error(res?.error || "Native Android BLE connection to xBloom failed.");
          }

          const resolvedDeviceId = res.deviceId || "xbloom-native";
          const resolvedDeviceName = res.deviceName || "XBLOOM";
          const nativeGatt: XBloomGattLink = {
            deviceId: resolvedDeviceId,
            name: resolvedDeviceName,
            isConnected: () => Boolean(session && !session.aborted),
            isWedged: () => false,
            discoverServices: async () => [],
            startNotifications: async () => undefined,
            read: async () => new Uint8Array(0),
            write: async (_svc, _ch, bytes, writeOpts) => {
              const clean = toStandaloneU8(bytes);
              const wRes = await plugin.writeFrame({
                hex: bytesToHex(clean),
                waitAck: !writeOpts.withoutResponse,
                timeoutMs: writeOpts.timeoutMs ?? 3500,
              });
              if (wRes && wRes.ok === false) {
                throw new Error(wRes.error || "Native xBloom BLE writeFrame failed.");
              }
              return true;
            },
            resetConnection: async () => {
              await plugin.disconnect();
              const reconn = await plugin.connect({ timeoutMs: 12_000 });
              syncNativeDiagLines(reconn?.diagLog);
              if (!reconn || reconn.ok === false || reconn.connected === false) {
                throw new Error(reconn?.error || "Native Android BLE reconnect failed.");
              }
            },
            disconnect: async () => {
              await plugin.disconnect();
            },
          };

          const notifyOk = res.notifyActive !== false;
          const sess: ActiveSession = {
            gatt: nativeGatt,
            profile: nativeProfile,
            services: [],
            notifyActive: notifyOk,
            writeMode: "without-response",
            nativeDirect: true,
            nativeCleanup: cleanupNative,
            aborted: false,
            statusQueriedAtMs: Date.now(),
            assembler: createXBloomStreamAssembler(1024),
            echoWaiters: new Map(),
            opChain: Promise.resolve(),
          };
          activeNativeSess = sess;
          session = sess;

          const mtuLabel = typeof res.mtu === "number" && res.mtu > 0 ? res.mtu : 185;
          updateState({
            connected: true,
            connecting: false,
            connectPhase: "",
            deviceId: resolvedDeviceId,
            deviceName: resolvedDeviceName,
            activeGattLabel: `native/TRANSPORT_LE(MTU ${mtuLabel})`,
            writeMode: "without-response",
            notifyMode: notifyOk ? "notify" : "paced",
            handshakeOk: true,
            writeReady: true,
            lastErrorCode: "",
            lastError: "",
          });
          for (const chunk of pendingNotifyChunks.splice(0)) {
            handleRxBytes(sess, chunk);
          }
          logDiag(
            "info",
            `2/2 Native BLE ready: ${resolvedDeviceName} (TRANSPORT_LE, MTU=${mtuLabel}, FFE2 notify=${notifyOk ? "active" : "paced"})`,
          );
          return state;
        } catch (nativeErr) {
          await cleanupNative();
          const msg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
          logDiag("error", `Native BLE connect failed: ${msg}`);
          updateState({
            connected: false,
            connecting: false,
            connectPhase: "",
            lastErrorCode: "gatt_connect_failed",
            lastError: msg,
          });
          throw nativeErr;
        }
      }

      let device: XBloomTransportDevice;
      try {
        device = await transport.requestDevice(opts);
        logDiag("info", `1/4 Picker authorized "${device.name}"`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        updateState({
          connecting: false,
          connectPhase: "",
          lastErrorCode: "picker_cancelled",
          lastError: msg,
        });
        logDiag("warn", `Picker stopped: ${msg}`);
        throw err;
      }

      let gatt: XBloomGattLink | null = null;
      let services: readonly XBloomGattServiceInfo[] = [];
      let profile: XBloomDiscoveredProfile | null = null;
      let lastErr: unknown = null;

      for (let attempt = 1; attempt <= 3; attempt++) {
        const backoff = timings.retryBackoffMs[attempt - 1] ?? 0;
        if (backoff > 0) await waitMs(backoff);

        updateState({
          connectPhase: `Step 2/4: Opening GATT link (${attempt}/3)...`,
          deviceId: device.deviceId,
          deviceName: device.name,
        });

        try {
          gatt = await transport.connectGatt(device, () => {
            if (intentionalDisconnect) return;
            session = null;
            logDiag("warn", "GATT link disconnected by remote peripheral.");
            updateState({
              connected: false,
              connecting: false,
              connectPhase: "",
              handshakeOk: false,
              writeReady: false,
              notifyMode: "none",
              recipeArmed: false,
            });
          });
          logDiag("info", `2/4 GATT connected (attempt ${attempt}/3)`);
          // BT-184: Universal post-connect settle for mock/custom transports before GATT discovery
          if (transport.kind !== "web-bluetooth" && timings.postConnectSettleMs > 0) {
            await waitMs(timings.postConnectSettleMs);
          }

          updateState({ connectPhase: `Step 3/4: Discovering xBloom GATT services (${attempt}/3)...` });
          services = await gatt.discoverServices([
            XBLOOM_UUID.PRIMARY_SVC,
            XBLOOM_UUID.SHORT_FFE0_SVC,
            ...XBLOOM_OPTIONAL_SERVICES,
          ]);
          profile = discoverXBloomGattProfile(services);
          if (!profile) {
            throw new Error(
              "xBloom BLE write characteristic (FFE1) not found: close the official xBloom app first.",
            );
          }
          logDiag(
            "info",
            `3/4 Discovered ${shortUuid(profile.writeServiceUuid)}/${shortUuid(profile.writeUuid)}`,
          );
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          logDiag("warn", `Attempt ${attempt}/3 failed: ${msg}`);
          if (gatt) {
            try {
              await gatt.disconnect();
            } catch {
              // Ignore teardown error
            }
            gatt = null;
          }
          if (attempt >= 3 || !isTransientOrWedgedError(err)) {
            break;
          }
        }
      }

      if (!gatt || !profile) {
        const msg = lastErr instanceof Error ? lastErr.message : String(lastErr ?? "GATT connect failed.");
        const code: XBloomErrorCode = /FFE1/i.test(msg)
          ? "gatt_missing_ffe1"
          : "gatt_connect_failed";
        updateState({
          connecting: false,
          connectPhase: "",
          lastErrorCode: code,
          lastError: msg,
        });
        throw new Error(msg);
      }

      // BT-184: FFE1 strictly uses ATT Write Command 0x52 ("without-response") — NEVER ATT 0x12!
      const initialWriteMode: XBloomWriteMode = "without-response";

      const sess: ActiveSession = {
        gatt,
        profile,
        services,
        notifyActive: false,
        writeMode: initialWriteMode,
        nativeDirect: false,
        aborted: false,
        statusQueriedAtMs: 0,
        assembler: createXBloomStreamAssembler(1024),
        echoWaiters: new Map(),
        opChain: Promise.resolve(),
      };
      session = sess;

      updateState({
        activeGattLabel: `${shortUuid(profile.writeServiceUuid)}/${shortUuid(profile.writeUuid)}`,
        writeMode: initialWriteMode,
        connectPhase: "Step 4/4: Subscribing FFE2 notifications...",
      });

      const rediscoverPrimaryProfile = async (): Promise<void> => {
        const refreshed = await gatt!.discoverServices([
          XBLOOM_UUID.PRIMARY_SVC,
          XBLOOM_UUID.SHORT_FFE0_SVC,
        ]);
        const nextProfile = discoverXBloomGattProfile(refreshed);
        if (nextProfile) {
          sess.services = refreshed;
          sess.profile = nextProfile;
        }
      };

      // Step 4a: Clean 0xFFE2 subscribe + retry-once + clean paced fallback (ZERO FFE3 reads, ZERO ATT 0x12!)
      if (sess.profile.notifyServiceUuid && sess.profile.notifyUuid) {
        await waitMs(timings.postDiscoverySettleMs);
        let subscribed = false;
        for (let subAttempt = 1; subAttempt <= 2; subAttempt++) {
          const subTimeout = subAttempt === 1 ? timings.notifyStartMs : timings.notifyRetryMs;
          try {
            logDiag(
              "info",
              `4a/4 Subscribing FFE2 (${shortUuid(sess.profile.notifyUuid)}, attempt=${subAttempt}/2, timeout=${subTimeout}ms)`,
            );
            await withTimeout(
              gatt.startNotifications(
                sess.profile.notifyServiceUuid!,
                sess.profile.notifyUuid!,
                (chunk) => handleRxBytes(sess, chunk),
                { timeoutMs: subTimeout },
              ),
              subTimeout + 300,
              "FFE2 startNotifications",
            );
            sess.notifyActive = true;
            subscribed = true;
            updateState({ notifyMode: "notify" });
            logDiag("info", "4a/4 FFE2 notify active");
            await waitMs(timings.notifySettleMs);
            break;
          } catch (nErr) {
            const nMsg = nErr instanceof Error ? nErr.message : String(nErr);
            sess.notifyActive = false;
            if (subAttempt === 1) {
              logDiag(
                "warn",
                `4a/4 FFE2 notify attempt 1 failed (${nMsg}): resetting GATT & retrying once`,
              );
              await gatt.resetConnection({ settleMs: timings.resetSettleMs });
              await rediscoverPrimaryProfile();
              await waitMs(timings.postDiscoverySettleMs);
            } else {
              logDiag(
                "warn",
                `4a/4 FFE2 notify attempt 2 failed (${nMsg}): clean reset into paced FFE1 write mode`,
              );
              await gatt.resetConnection({ settleMs: Math.min(600, timings.resetSettleMs) });
              await rediscoverPrimaryProfile();
            }
          }
        }
        if (!subscribed) {
          sess.notifyActive = false;
          updateState({ notifyMode: "paced" });
          logDiag("info", "4a/4 Clean FFE1 write link ready (paced mode, ATT 0x52)");
        }
      } else {
        updateState({ notifyMode: "paced" });
      }

      // Step 4b: Session Start 0xA4 (8100) -> 400ms -> Status Query 0x56 (8022) via ATT 0x52
      updateState({ connectPhase: "Step 4/4: Waking xBloom session (8100 -> 8022)..." });
      const hsFrame = encodeXBloomWireFrame(XBLOOM_CMD.HANDSHAKE, [185, 1]);
      const statusFrame = encodeXBloomWireFrame(XBLOOM_CMD.BACK_TO_HOME);
      let handshakePassed = false;
      try {
        const hsRes = await runExclusive(sess, () =>
          writeFrameConfirmed(sess, "handshake", hsFrame, {
            timeoutMs: timings.echoTimeoutMs,
            writeTimeoutMs: timings.steadyWriteMs,
            maxAttempts: 1,
            allowSilentAccept: true,
          }),
        );
        handshakePassed = hsRes.ok;
        if (hsRes.echoed) updateState({ handshakeOk: true });
        if (!handshakePassed) {
          throw new Error("xBloom FFE1 8100 handshake write did not complete.");
        }

        // Wait 400ms (scaled cleanly by pacedStepDelayMs in fast tests), then send 0x56 (8022)
        // so XBLOOM exits its post-connect transitional state and emits 40521/8023 status!
        await waitMs(Math.min(400, timings.pacedStepDelayMs));
        await runExclusive(sess, () =>
          writeFrameConfirmed(sess, "status_query", statusFrame, {
            timeoutMs: Math.min(1200, timings.echoTimeoutMs),
            writeTimeoutMs: timings.steadyWriteMs,
            maxAttempts: 1,
            allowSilentAccept: true,
          }),
        );
        sess.statusQueriedAtMs = Date.now();
      } catch (hsErr) {
        const hsMsg = hsErr instanceof Error ? hsErr.message : String(hsErr);
        logDiag("error", `4b/4 Handshake failed: ${hsMsg}`);
        await disconnectInternal(true);
        const isAndroidWeb = isAndroidWebBrowser() || (transport.kind === "web-bluetooth" && isAndroidHost);
        const friendlyMsg = isAndroidWeb
          ? "Android Chrome blocked GATT writes to xBloom (Realtek TRANSPORT_AUTO limit or another app holding xBloom's single BLE slot). 1) Force-close the official xBloom app and any older BeanTelligence app, and Forget XBLOOM in Android Bluetooth Settings if paired there. 2) For guaranteed Pixel + xBloom BLE, install the BeanTelligence Android App (.APK) below (uses native TRANSPORT_LE + MTU 185)."
          : hsMsg;
        updateState({
          lastErrorCode: isAndroidWeb ? "gatt_att_blocked" : "gatt_wedged",
          lastError: friendlyMsg,
        });
        throw isAndroidWeb ? new Error(friendlyMsg) : hsErr;
      }

      updateState({
        connected: true,
        connecting: false,
        connectPhase: "",
        writeReady: handshakePassed,
      });
      logDiag(
        "info",
        `4b/4 Ready: write=${shortUuid(sess.profile.writeUuid)}(${sess.writeMode}), notify=${sess.notifyActive ? shortUuid(sess.profile.notifyUuid) : "paced"}`,
      );
      return state;
    },
    async disconnect(): Promise<void> {
      logDiag("info", "Disconnecting xBloom GATT link");
      await disconnectInternal(true);
    },
    async sendHandshake(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          "handshake",
          encodeXBloomWireFrame(XBLOOM_CMD.HANDSHAKE, [185, 1]),
          { allowSilentAccept: true },
        );
        if (res.echoed) updateState({ handshakeOk: true });
        return res.ok;
      });
    },
    async pushRecipe(profile, opts): Promise<XBloomPushRecipeResult> {
      const sess = requireConnectedSession();
      const bundle = buildXBloomLoadFrames(profile, opts);
      const sig = computeRecipeSignature(profile, opts);
      const totalWireBytes = bundle.frames.reduce((sum, f) => sum + f.frame.length, 0);

      return runExclusive(sess, async () => {
        // BT-184: Ensure >= 1200ms post-0x56 status settle on a fresh connection so
        // 8102 -> 8104 -> 8001/8004 always arm cleanly on XBLOOM Studio!
        if (sess.statusQueriedAtMs > 0 && timings.postStatusSettleMs > 0) {
          const sinceStatusMs = Date.now() - sess.statusQueriedAtMs;
          if (sinceStatusMs < timings.postStatusSettleMs) {
            await waitMs(timings.postStatusSettleMs - sinceStatusMs);
          }
        }
        if (!sess.notifyActive && state.recipeArmed) {
          await writeRawChunked(
            sess,
            encodeXBloomWireFrame(XBLOOM_CMD.QUIT_RECIPE),
            timings.steadyWriteMs,
          );
          await waitMs(timings.pacedStepDelayMs);
        }

        logDiag(
          "info",
          `Push recipe: ${bundle.frames.length} frames (${bundle.meta.totalMl} mL, cmd=${bundle.meta.recipeCmd})`,
        );

        let echoedCount = 0;
        let allOk = true;
        for (const step of bundle.frames) {
          const res = await writeFrameConfirmed(sess, step.name, step.frame, {
            allowSilentAccept: !sess.notifyActive,
          });
          if (!res.ok) {
            allOk = false;
            break;
          }
          if (res.echoed) echoedCount += 1;
        }

        updateState({
          recipeArmed: allOk,
          armedSignature: allOk ? sig : "",
          stage: allOk ? "armed" : state.stage,
          writeReady: allOk,
        });

        logDiag(
          allOk ? "info" : "warn",
          allOk
            ? `Push recipe OK: armed (${echoedCount}/${bundle.frames.length} echoed)`
            : "Push recipe unconfirmed",
        );

        return {
          ok: allOk,
          armed: allOk,
          echoedCount,
          preGround: bundle.meta.preGround,
          recipeCmd: bundle.meta.recipeCmd,
          totalMl: bundle.meta.totalMl,
          totalWireBytes,
          frames: bundle.frames.map((f) => f.frame),
        };
      });
    },
    async startBrew(profile, opts): Promise<XBloomStartBrewResult> {
      const sess = requireConnectedSession();
      if (profile) {
        const sig = computeRecipeSignature(profile, opts);
        if (!state.recipeArmed || state.armedSignature !== sig || opts?.forcePush) {
          const pushRes = await this.pushRecipe(profile, opts);
          if (!pushRes.ok) {
            return {
              ok: false,
              started: false,
              stage: state.stage,
              reason: state.lastError || "Failed to arm xBloom recipe before starting brew.",
            };
          }
        }
      }

      return runExclusive(sess, async () => {
        logDiag("info", "Start brew: sending 8002 EXECUTE");
        const execRes = await writeFrameConfirmed(
          sess,
          "execute",
          encodeXBloomWireFrame(XBLOOM_CMD.EXECUTE),
          { allowSilentAccept: !sess.notifyActive },
        );
        if (!execRes.ok) {
          return {
            ok: false,
            started: false,
            stage: state.stage,
            reason: state.lastError || "xBloom did not acknowledge 8002 EXECUTE.",
          };
        }

        if (sess.notifyActive && timings.confirmWatchMs > 0) {
          await waitMs(timings.confirmWatchMs);
          if (state.activity === 30 && state.stage !== "grinding" && state.stage !== "pouring") {
            logDiag("info", "Start brew: nudging awaiting_confirm (activity 30) with 40518");
            await writeRawChunked(
              sess,
              encodeXBloomWireFrame(XBLOOM_CMD.BREW_PAUSE),
              timings.steadyWriteMs,
            );
          }
        }

        const nextStage: XBloomStage =
          state.stage === "idle" || state.stage === "armed"
            ? profile && resolvePreGroundFlag(profile, opts)
              ? "pouring"
              : "grinding"
            : state.stage;
        updateState({ recipeArmed: false, stage: nextStage });
        logDiag("info", `Start brew OK (stage=${nextStage})`);
        return { ok: true, started: true, stage: nextStage };
      });
    },
    async pauseBrew(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          "pause",
          encodeXBloomWireFrame(XBLOOM_CMD.BREW_PAUSE),
          { allowSilentAccept: true },
        );
        if (res.ok) updateState({ stage: "paused" });
        return res.ok;
      });
    },
    async resumeBrew(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          "resume",
          encodeXBloomWireFrame(XBLOOM_CMD.BREW_RESUME),
          { allowSilentAccept: true },
        );
        if (res.ok) updateState({ stage: "pouring" });
        return res.ok;
      });
    },
    async stopBrew(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const cmd =
          state.recipeArmed && (state.stage === "armed" || state.stage === "idle")
            ? XBLOOM_CMD.QUIT_RECIPE
            : XBLOOM_CMD.BREW_STOP;
        const res = await writeFrameConfirmed(sess, "stop", encodeXBloomWireFrame(cmd), {
          allowSilentAccept: true,
        });
        if (res.ok) updateState({ stage: "idle", recipeArmed: false, armedSignature: "" });
        return res.ok;
      });
    },
    async tareScale(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          "tare",
          encodeXBloomWireFrame(XBLOOM_CMD.TARE),
          { allowSilentAccept: true },
        );
        if (res.ok) updateState({ weightG: 0 });
        return res.ok;
      });
    },
    async backToHome(): Promise<boolean> {
      const sess = requireConnectedSession();
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          "back_to_home",
          encodeXBloomWireFrame(XBLOOM_CMD.BACK_TO_HOME),
          { allowSilentAccept: true },
        );
        if (res.ok) updateState({ stage: "idle", module: "home", recipeArmed: false });
        return res.ok;
      });
    },
    async setMachineMode(mode): Promise<boolean> {
      const sess = requireConnectedSession();
      const payload = hexToBytes(mode === "auto" ? "91327856" : "00000000");
      return runExclusive(sess, async () => {
        const res = await writeFrameConfirmed(
          sess,
          `mode_${mode}`,
          encodeXBloomWireFrame(XBLOOM_CMD.MODE_TYPE, payload, { frameType: 2 }),
          { allowSilentAccept: true },
        );
        return res.ok;
      });
    },
    getBleDiagnosticLog(): readonly XBloomBleDiagnosticEntry[] {
      return [...diagLog];
    },
    clearDiagnosticLog(): void {
      diagLog.length = 0;
    },
    dispose(): void {
      disposed = true;
      void disconnectInternal(true);
      stateListeners.clear();
      telemetryListeners.clear();
    },
  };
}
