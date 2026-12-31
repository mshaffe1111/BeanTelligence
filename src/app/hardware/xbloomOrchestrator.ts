/**
 * xBloom Studio / Original App Orchestrator (Sprint 11 Hardware Seam).
 *
 * Coordinates real Web Bluetooth GATT (`xbloomBle.ts`), W3C Web NFC (`xbloomNfc.ts`),
 * the lossless physical NFC UID card vault (`workspaceController.ts`), core xBloom
 * recipe parsing (`src/core/xbloom`), and live 3D dot-matrix OLED telemetry mirroring
 * (`stageBridge.setXBloomReadout`).
 *
 * Never fakes a mock Bluetooth connection in production: `connectBluetooth()` always
 * executes the real browser Web Bluetooth GATT stack via `xbloomBle.ts`.
 */

import {
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  encodeXBloomNfcPayload,
  normalizeNfcUid,
  parseXBloomCardToCoffeeAndRecipe,
} from "../../core/index.ts";
import type {
  CoffeeBag,
  ParsedXBloomImport,
  UpsertXBloomBoundCardInput,
  XBloomBoundCardEntry,
  XBloomRecipeCard,
} from "../../core/index.ts";
import type {
  XBloomMachineState,
  XBloomReadoutTelemetry,
} from "../../scene3d/index.ts";
import type {
  XBloomBleClient,
  XBloomBleDiagnosticEntry,
  XBloomClientState,
  XBloomPushRecipeResult,
  XBloomStage,
  XBloomStartBrewResult,
} from "./xbloomBle.ts";
import { xbloomCardToProfile } from "./xbloomNfc.ts";
import type {
  XBloomDecodedCardResult,
  XBloomNfcController,
} from "./xbloomNfc.ts";

export type XBloomOrchestratorConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type XBloomMachinePhase =
  | "idle"
  | "grinding"
  | "heating"
  | "pouring"
  | "paused"
  | "complete";

export interface XBloomOrchestratorState {
  readonly connectionState: XBloomOrchestratorConnectionState;
  readonly deviceName: string;
  readonly machinePhase: XBloomMachinePhase;
  readonly liveTempC: number | null;
  readonly liveWeightG: number | null;
  readonly activePourStep: number;
  readonly lastScannedUid: string | null;
  readonly lastMachineScannedPodId: string | null;
  readonly liveGrindSize: number | null;
  readonly liveGrindRpm: number | null;
  readonly liveRatio: number | null;
  readonly activeCard: XBloomRecipeCard | null;
  readonly diagnosticLog: readonly string[];
  readonly webBluetoothSupported: boolean;
  readonly webNfcSupported: boolean;
  readonly lastError: string | null;
}

export interface XBloomVaultPort {
  getXBloomCardVault(): Record<string, XBloomBoundCardEntry>;
  lookupXBloomBoundCard(query: { uid?: string; xid?: string }): XBloomBoundCardEntry | null;
  bindXBloomCardToUid(input: UpsertXBloomBoundCardInput): unknown;
}

export interface XBloomStageReadoutPort {
  setXBloomReadout(readout: Partial<XBloomReadoutTelemetry> | null): void;
}

export interface XBloomOrchestratorDeps {
  readonly xbloom: XBloomBleClient;
  readonly nfc: XBloomNfcController;
  readonly workspace: XBloomVaultPort;
  readonly stage3d: XBloomStageReadoutPort;
}

export interface XBloomOrchestrator {
  getState(): Readonly<XBloomOrchestratorState>;
  subscribe(listener: (state: Readonly<XBloomOrchestratorState>) => void): () => void;
  onMachinePodScanned(listener: (podId: string) => void): () => void;
  scanNfcCard(options?: { signal?: AbortSignal }): Promise<XBloomDecodedCardResult>;
  lookupCloudRecipe(idOrXid: string, timeoutMs?: number): Promise<XBloomDecodedCardResult>;
  importCardOrSharePayload(rawInput: string): ParsedXBloomImport;
  bindActiveCardToUid(
    uid: string,
    card: XBloomRecipeCard,
    bag?: Partial<CoffeeBag>,
    shareUrl?: string,
  ): XBloomBoundCardEntry;
  setActiveCard(card: XBloomRecipeCard | null, sync3d?: boolean): void;
  formatNdefHex(card?: XBloomRecipeCard | null): string;
  connectBluetooth(): Promise<Readonly<XBloomOrchestratorState>>;
  disconnectBluetooth(): Promise<void>;
  pushRecipeToMachine(card: XBloomRecipeCard): Promise<XBloomPushRecipeResult>;
  startMachineBrew(
    card: XBloomRecipeCard,
  ): Promise<{ push: XBloomPushRecipeResult; start: XBloomStartBrewResult }>;
  stopMachineBrew(): Promise<boolean>;
  /** BT-191: Appends an external hardware/GPU diagnostic entry (e.g. `[3D:gpu]`) to Settings Diagnostics. */
  recordExternalDiagnostic(kind: string, message: string): void;
  getDiagnosticReportText(): string;
  dispose(): void;
}

const MAX_ORCHESTRATOR_LOG_ENTRIES = 120;

function mapStageToMachinePhase(stage: XBloomStage): XBloomMachinePhase {
  switch (stage) {
    case "grinding":
      return "grinding";
    case "armed":
      return "heating";
    case "blooming":
    case "pouring":
    case "draining":
    case "active":
      return "pouring";
    case "paused":
      return "paused";
    case "done":
      return "complete";
    default:
      return "idle";
  }
}

function mapPhaseTo3dMachineState(phase: XBloomMachinePhase): XBloomMachineState {
  switch (phase) {
    case "grinding":
      return "GRINDING";
    case "heating":
      return "HEATING";
    case "pouring":
      return "POUR";
    case "paused":
      return "PAUSED";
    case "complete":
      return "DONE";
    default:
      return "IDLE";
  }
}

function mapClientToConnectionState(st: XBloomClientState): XBloomOrchestratorConnectionState {
  if (st.connected) return "connected";
  if (st.connecting) return "connecting";
  if (st.lastError) return "error";
  return "disconnected";
}

function formatBleDiagLine(entry: XBloomBleDiagnosticEntry): string {
  const iso = Number.isFinite(entry.timestampMs)
    ? new Date(entry.timestampMs).toISOString().slice(11, 23)
    : "00:00:00.000";
  return `[${iso}] [BLE:${entry.level}] ${entry.message}`;
}

export function createXBloomOrchestrator(deps: XBloomOrchestratorDeps): XBloomOrchestrator {
  const { xbloom, nfc, workspace, stage3d } = deps;
  const listeners = new Set<(state: Readonly<XBloomOrchestratorState>) => void>();
  const podScanListeners = new Set<(podId: string) => void>();
  const eventLog: string[] = [];
  let disposed = false;

  const initialBle = xbloom.getState();
  let state: XBloomOrchestratorState = {
    connectionState: mapClientToConnectionState(initialBle),
    deviceName: initialBle.deviceName,
    machinePhase: mapStageToMachinePhase(initialBle.stage),
    liveTempC: initialBle.tempC,
    liveWeightG: initialBle.weightG,
    activePourStep: initialBle.pourIndex ?? 0,
    lastScannedUid: null,
    lastMachineScannedPodId: initialBle.lastScannedPodId || null,
    liveGrindSize: initialBle.grindSizeCurrent ?? null,
    liveGrindRpm: initialBle.grindRpmCurrent ?? null,
    liveRatio: initialBle.ratioCurrent ?? null,
    activeCard: null,
    diagnosticLog: [],
    webBluetoothSupported: xbloom.isSupported(),
    webNfcSupported: nfc.isSupported(),
    lastError: initialBle.lastError || null,
  };

  const buildCombinedDiagnosticLog = (): string[] => {
    const bleLines = xbloom.getBleDiagnosticLog().map(formatBleDiagLine);
    const merged = [...bleLines, ...eventLog];
    return merged.slice(-MAX_ORCHESTRATOR_LOG_ENTRIES);
  };

  const appendEvent = (kind: string, message: string): void => {
    const stamp = new Date().toISOString().slice(11, 23);
    eventLog.push(`[${stamp}] [${kind}] ${message}`);
    if (eventLog.length > MAX_ORCHESTRATOR_LOG_ENTRIES) {
      eventLog.splice(0, eventLog.length - MAX_ORCHESTRATOR_LOG_ENTRIES);
    }
  };

  const emit = (): void => {
    if (disposed) return;
    const snap = state;
    for (const listener of listeners) {
      listener(snap);
    }
  };

  const push3dReadout = (nextState: XBloomOrchestratorState): void => {
    const card = nextState.activeCard;
    const pourTotal = card ? card.pours.length : undefined;
    const pourIdx0 =
      card && nextState.activePourStep > 0
        ? Math.min(card.pours.length - 1, nextState.activePourStep - 1)
        : 0;
    const activePour = card?.pours[pourIdx0];

    const readout: Partial<XBloomReadoutTelemetry> = {
      machineState: mapPhaseTo3dMachineState(nextState.machinePhase),
      ...(card
        ? {
            grindSize: card.useBuiltInGrinder ? card.grindSize : null,
            rpm: card.rpm,
            totalWaterMl: card.totalWaterMl,
            doseG: card.doseG,
            pourTotal,
            pourNumber:
              nextState.activePourStep > 0
                ? Math.min(card.pours.length, nextState.activePourStep)
                : 1,
            pattern: activePour?.pattern,
            agitation: activePour?.agitation,
            tempC:
              nextState.liveTempC !== null
                ? nextState.liveTempC
                : activePour?.tempC,
          }
        : nextState.liveTempC !== null
          ? { tempC: nextState.liveTempC }
          : {}),
      ...(nextState.liveWeightG !== null ? { weightG: nextState.liveWeightG } : {}),
    };
    stage3d.setXBloomReadout(readout);
  };

  const updateState = (
    partial: Partial<XBloomOrchestratorState>,
    sync3d = true,
  ): Readonly<XBloomOrchestratorState> => {
    state = {
      ...state,
      ...partial,
      diagnosticLog: buildCombinedDiagnosticLog(),
    };
    if (sync3d) {
      push3dReadout(state);
    }
    emit();
    return state;
  };

  const unsubBleState = xbloom.subscribe((ble) => {
    if (disposed) return;
    const nextPhase = mapStageToMachinePhase(ble.stage);
    const liveWeight = ble.weightG ?? ble.waterMl ?? state.liveWeightG;
    updateState({
      connectionState: mapClientToConnectionState(ble),
      deviceName: ble.deviceName,
      machinePhase: nextPhase,
      liveTempC: ble.tempC ?? state.liveTempC,
      liveWeightG: liveWeight,
      activePourStep: ble.pourIndex ?? (nextPhase === "idle" ? 0 : state.activePourStep),
      lastError: ble.lastError || null,
    });
  });

  const unsubBleTelemetry = xbloom.onTelemetry((frame) => {
    if (disposed) return;
    const nextPhase = frame.stage ? mapStageToMachinePhase(frame.stage) : state.machinePhase;
    const nextWeight =
      frame.weightG !== null
        ? frame.weightG
        : frame.waterMl !== null
          ? frame.waterMl
          : state.liveWeightG;
    const nextPourStep =
      frame.pourIndex !== null
        ? frame.pourIndex
        : nextPhase === "idle"
          ? 0
          : state.activePourStep;
    const nextPodId = frame.scannedPodId || state.lastMachineScannedPodId;
    if (frame.scannedPodId) {
      appendEvent("BLE", `Machine-top NFC card scanned: XID ${frame.scannedPodId}`);
    }
    updateState({
      machinePhase: nextPhase,
      liveTempC: frame.tempC ?? state.liveTempC,
      liveWeightG: nextWeight,
      activePourStep: nextPourStep,
      lastMachineScannedPodId: nextPodId,
      liveGrindSize: frame.grindSizeCurrent ?? state.liveGrindSize,
      liveGrindRpm: frame.grindRpmCurrent ?? state.liveGrindRpm,
      liveRatio: frame.ratioCurrent ?? state.liveRatio,
    });
    if (frame.scannedPodId) {
      for (const cb of podScanListeners) {
        cb(frame.scannedPodId);
      }
    }
  });

  const resolvePresetCard = (rawInput: string): XBloomRecipeCard | null => {
    const trimmed = rawInput.trim().toLowerCase();
    if (!trimmed) return null;
    for (const preset of BUILTIN_XBLOOM_REFERENCE_CARDS) {
      if (
        preset.id.toLowerCase() === trimmed ||
        preset.card.xid.toLowerCase() === trimmed ||
        preset.card.id.toLowerCase() === trimmed ||
        preset.card.title.toLowerCase() === trimmed
      ) {
        return preset.card;
      }
    }
    return null;
  };

  return {
    getState(): Readonly<XBloomOrchestratorState> {
      return state;
    },
    subscribe(listener: (next: Readonly<XBloomOrchestratorState>) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onMachinePodScanned(listener: (podId: string) => void): () => void {
      podScanListeners.add(listener);
      return () => {
        podScanListeners.delete(listener);
      };
    },
    lookupCloudRecipe(idOrXid: string, timeoutMs = 1800): Promise<XBloomDecodedCardResult> {
      return nfc.fetchCloudRecipe(idOrXid, undefined, timeoutMs);
    },
    async scanNfcCard(options?: { signal?: AbortSignal }): Promise<XBloomDecodedCardResult> {
      appendEvent("NFC", "Starting W3C Web NFC card scan...");
      const res = await nfc.scanCard({
        signal: options?.signal,
        vaultLookup: (query) => workspace.lookupXBloomBoundCard(query),
      });

      const normUid = res.uid ? normalizeNfcUid(res.uid) : state.lastScannedUid;
      // BT-185: Always log full [NFC:hex] diagnostic line so zero bytes are hidden on physical cards
      appendEvent(
        "NFC:hex",
        `uid=${normUid ?? "none"} ${res.ndefDebugSummary ?? "records=0"} hex=${res.rawHex || "(0B non-NDEF ISO-15693)"}`,
      );
      let resolvedCard: XBloomRecipeCard | null = state.activeCard;

      if (res.boundCard) {
        resolvedCard = res.boundCard.card;
        appendEvent(
          "NFC",
          `Resolved bound physical card UID ${res.boundCard.uid} -> ${resolvedCard.title}`,
        );
      } else if (res.ok && res.xbloomProfile) {
        const parsed = parseXBloomCardToCoffeeAndRecipe({
          title: res.xbloomProfile.name ?? res.coffeeBagHint.name ?? "xBloom NFC Card",
          xid: res.xid ?? "",
          model: res.xbloomProfile.model ?? "studio",
          cupType:
            res.xbloomProfile.vessel === "xpod"
              ? "xpod"
              : res.xbloomProfile.vessel === "third_party"
                ? "other"
                : "omni_dripper_2",
          doseG: res.xbloomProfile.doseG,
          ratio: res.xbloomProfile.ratio,
          grindSize: res.xbloomProfile.preGround ? 0 : res.xbloomProfile.grindStep,
          grinderOn: res.xbloomProfile.grinderOn,
          rpm: res.xbloomProfile.grindRpm,
          pours: res.xbloomProfile.pours.map((p) => ({
            volumeMl: p.volumeMl,
            tempC: p.tempC,
            pattern: p.pattern,
            agitation: p.agitation,
            pauseS: p.pauseS,
            flowRateMlPerS: p.flowRateMls,
          })),
        });
        resolvedCard = parsed.card;
        appendEvent("NFC", `Decoded ${res.format} card -> ${resolvedCard.title}`);
      } else {
        appendEvent(
          "NFC",
          `Scan completed (${res.format}${normUid ? `, UID ${normUid}` : ""}): ${res.warnings[0] ?? "unbound card"}`,
        );
      }

      updateState({
        lastScannedUid: normUid,
        activeCard: resolvedCard,
        lastError: res.ok ? null : (res.warnings[0] ?? null),
      });
      return res;
    },
    importCardOrSharePayload(rawInput: string): ParsedXBloomImport {
      const trimmed = rawInput.trim();
      const presetCard = resolvePresetCard(trimmed);
      let parsed: ParsedXBloomImport;

      if (presetCard) {
        parsed = parseXBloomCardToCoffeeAndRecipe(presetCard as unknown as Record<string, unknown>);
        appendEvent("IMPORT", `Loaded built-in reference card ${presetCard.xid}: ${presetCard.title}`);
      } else {
        const vaultHit = workspace.lookupXBloomBoundCard({ uid: trimmed, xid: trimmed });
        if (vaultHit) {
          parsed = parseXBloomCardToCoffeeAndRecipe(vaultHit.card as unknown as Record<string, unknown>);
          parsed = {
            ...parsed,
            coffee: {
              ...parsed.coffee,
              ...vaultHit.bag,
            },
          };
          appendEvent("IMPORT", `Loaded bound vault card ${vaultHit.uid} (${vaultHit.card.title})`);
        } else {
          parsed = parseXBloomCardToCoffeeAndRecipe(trimmed);
          appendEvent("IMPORT", `Parsed xBloom card payload -> ${parsed.card.title} (${parsed.card.pours.length} pours)`);
        }
      }

      updateState({
        activeCard: parsed.card,
        lastError: null,
      });
      return parsed;
    },
    bindActiveCardToUid(
      uid: string,
      card: XBloomRecipeCard,
      bag?: Partial<CoffeeBag>,
      shareUrl?: string,
    ): XBloomBoundCardEntry {
      const normUid = normalizeNfcUid(uid);
      workspace.bindXBloomCardToUid({
        uid: normUid,
        card,
        bag: bag ?? {},
        xid: card.xid || undefined,
        shareUrl,
      });
      const entry = workspace.lookupXBloomBoundCard({ uid: normUid });
      if (!entry) {
        throw new Error(`Failed to persist bound xBloom card for UID ${normUid}`);
      }
      appendEvent("VAULT", `Bound UID ${entry.uid} <-> ${card.title} (${card.xid || "no-xid"})`);
      updateState({
        lastScannedUid: entry.uid,
        activeCard: card,
        lastError: null,
      });
      return entry;
    },
    setActiveCard(card: XBloomRecipeCard | null, sync3d = true): void {
      updateState({ activeCard: card }, sync3d);
      if (card === null && sync3d) {
        stage3d.setXBloomReadout(null);
      }
    },
    formatNdefHex(card?: XBloomRecipeCard | null): string {
      const target = card === undefined ? state.activeCard : card;
      if (!target) return "";
      try {
        const bytes = encodeXBloomNfcPayload(target);
        const parts: string[] = [];
        for (let i = 0; i < bytes.length; i += 1) {
          parts.push((bytes[i]! & 0xff).toString(16).toUpperCase().padStart(2, "0"));
        }
        return parts.join(" ");
      } catch {
        return "";
      }
    },
    async connectBluetooth(): Promise<Readonly<XBloomOrchestratorState>> {
      appendEvent("BLE", "Connecting to xBloom via Web Bluetooth GATT...");
      try {
        await xbloom.connect();
        appendEvent("BLE", `Connected to ${xbloom.getState().deviceName || "xBloom"}`);
        return state;
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        const message = err instanceof Error ? err.message : String(err);
        const cancelled =
          name === "NotFoundError" ||
          name === "AbortError" ||
          xbloom.getState().lastErrorCode === "picker_cancelled" ||
          /cancel|no device selected/i.test(message);
        appendEvent("BLE", cancelled ? "Bluetooth chooser cancelled by user." : `Connect failed: ${message}`);
        updateState({
          connectionState: cancelled ? "disconnected" : "error",
          lastError: cancelled ? null : message,
        });
        throw err;
      }
    },
    async disconnectBluetooth(): Promise<void> {
      appendEvent("BLE", "Disconnecting xBloom Bluetooth session...");
      await xbloom.disconnect();
      updateState({
        connectionState: "disconnected",
        machinePhase: "idle",
        activePourStep: 0,
      });
    },
    async pushRecipeToMachine(card: XBloomRecipeCard): Promise<XBloomPushRecipeResult> {
      const profile = xbloomCardToProfile(card);
      appendEvent(
        "BLE",
        `Pushing recipe "${card.title}" (${card.doseG}g, ${card.totalWaterMl}mL, ${card.pours.length} pours)...`,
      );
      updateState({ activeCard: card, lastError: null });
      const res = await xbloom.pushRecipe(profile);
      appendEvent(
        "BLE",
        `Push result: ok=${res.ok}, armed=${res.armed}, cmd=${res.recipeCmd}, echoed=${res.echoedCount}`,
      );
      const failureReason = xbloom.getState().lastError || "Recipe push failed";
      updateState({
        activeCard: card,
        lastError: res.ok ? null : failureReason,
      });
      return res;
    },
    async startMachineBrew(
      card: XBloomRecipeCard,
    ): Promise<{ push: XBloomPushRecipeResult; start: XBloomStartBrewResult }> {
      const push = await this.pushRecipeToMachine(card);
      if (!push.ok) {
        const failedStart: XBloomStartBrewResult = {
          ok: false,
          started: false,
          stage: xbloom.getState().stage,
          reason: xbloom.getState().lastError || "push_failed",
        };
        return { push, start: failedStart };
      }
      appendEvent("BLE", `Sending 8002 EXECUTE start brew for "${card.title}"...`);
      const start = await xbloom.startBrew();
      appendEvent("BLE", `Start brew result: ok=${start.ok}, started=${start.started}`);
      if (start.ok) {
        updateState({
          activeCard: card,
          machinePhase: card.useBuiltInGrinder ? "grinding" : "heating",
          activePourStep: 1,
          lastError: null,
        });
      } else {
        updateState({
          lastError: start.reason ?? "Start brew refused",
        });
      }
      return { push, start };
    },
    async stopMachineBrew(): Promise<boolean> {
      appendEvent("BLE", "Sending stop / back-to-home command to xBloom...");
      const ok = await xbloom.stopBrew();
      updateState({
        machinePhase: "idle",
        activePourStep: 0,
      });
      return ok;
    },
    recordExternalDiagnostic(kind: string, message: string): void {
      const cleanKind = kind.trim() || "SYS";
      const cleanMsg = message.trim();
      if (!cleanMsg) return;
      appendEvent(cleanKind, cleanMsg);
      updateState({}, false);
    },
    getDiagnosticReportText(): string {
      const ble = xbloom.getState();
      const lines = [
        "=== BeanTelligence xBloom Hardware Diagnostic Report ===",
        `Connection: ${state.connectionState} (device=${state.deviceName || "none"}, model=${ble.hwModel || "unknown"})`,
        `Capabilities: WebBluetooth=${state.webBluetoothSupported}, WebNFC=${state.webNfcSupported}`,
        `GATT Transport: writeMode=${ble.writeMode}, notifyMode=${ble.notifyMode}, handshakeOk=${ble.handshakeOk}`,
        `Firmware/Serial: fw=${ble.fwVersion || "unknown"}, serial=${ble.serial || "unknown"}, attProbe=${ble.attProbeSummary || "none"}`,
        `Machine Phase: ${state.machinePhase}, tempC=${state.liveTempC ?? "n/a"}, weightG=${state.liveWeightG ?? "n/a"}, pourStep=${state.activePourStep}`,
        `Active Card: ${state.activeCard ? `${state.activeCard.title} [XID:${state.activeCard.xid || "none"}] (${state.activeCard.doseG}g / ${state.activeCard.totalWaterMl}mL / ${state.activeCard.pours.length} pours)` : "none"}`,
        `Last Scanned UID: ${state.lastScannedUid || "none"}`,
        `Bound Vault Cards: ${Object.keys(workspace.getXBloomCardVault()).length}`,
        `Last Error: ${state.lastError || "none"}`,
        "--- Event Log ---",
        ...buildCombinedDiagnosticLog(),
      ];
      return lines.join("\n");
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubBleState();
      unsubBleTelemetry();
      listeners.clear();
      podScanListeners.clear();
    },
  };
}
