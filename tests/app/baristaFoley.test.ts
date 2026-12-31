// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudioCueController } from "../../src/app/audio.ts";
import {
  playCardstockFlipRustle,
  playCountdownMarimbaPip,
  playDialDetentTick,
  playPassportStampThud,
  playSweetSpotBellChime,
} from "../../src/app/audio/baristaFoley.ts";
import { bootstrapApp } from "../../src/app/bootstrap.ts";
import { createBrewTimer } from "../../src/app/brewTimer.ts";
import type { BrewTimerPlan } from "../../src/app/brewTimer.ts";
import { resolveLocalHourOverride, resolveTimeOfDayMood } from "../../src/app/greetings.ts";
import { createStage3DBridge } from "../../src/app/stageBridge.ts";
import type { BrewStage3D, BrewStageDiagnostics } from "../../src/scene3d/index.ts";
import type { CoffeeBag } from "../../src/core/index.ts";

interface MockOscCall {
  type: string;
  frequencies: number[];
  startedAt: number | null;
  stoppedAt: number | null;
}

interface MockFilterCall {
  type: string;
  frequencies: number[];
}

function createMockAudioContext() {
  const oscillators: MockOscCall[] = [];
  const filters: MockFilterCall[] = [];
  let bufferSourceCount = 0;

  const makeParam = (onSet?: (v: number) => void) => ({
    setValueAtTime(v: number) {
      onSet?.(v);
    },
    linearRampToValueAtTime(v: number) {
      onSet?.(v);
    },
    exponentialRampToValueAtTime(v: number) {
      onSet?.(v);
    },
  });

  const ctx = {
    state: "running",
    currentTime: 1.25,
    sampleRate: 44100,
    destination: { disconnect() {} },
    resume: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    createGain() {
      return {
        gain: makeParam(),
        connect() {},
        disconnect() {},
      };
    },
    createBiquadFilter() {
      const rec: MockFilterCall = { type: "lowpass", frequencies: [] };
      filters.push(rec);
      return {
        get type() {
          return rec.type;
        },
        set type(v: string) {
          rec.type = v;
        },
        frequency: makeParam((v) => rec.frequencies.push(v)),
        Q: makeParam(),
        connect() {},
        disconnect() {},
      };
    },
    createOscillator() {
      const rec: MockOscCall = {
        type: "sine",
        frequencies: [],
        startedAt: null,
        stoppedAt: null,
      };
      oscillators.push(rec);
      const osc = {
        get type() {
          return rec.type;
        },
        set type(v: string) {
          rec.type = v;
        },
        frequency: makeParam((v) => rec.frequencies.push(v)),
        onended: null as null | (() => void),
        connect() {},
        disconnect() {},
        start(t?: number) {
          rec.startedAt = t ?? 0;
        },
        stop(t?: number) {
          rec.stoppedAt = t ?? 0;
          osc.onended?.();
        },
      };
      return osc;
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const channelData = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: () => channelData,
      };
    },
    createBufferSource() {
      bufferSourceCount += 1;
      const src = {
        buffer: null as unknown,
        onended: null as null | (() => void),
        connect() {},
        disconnect() {},
        start() {},
        stop() {
          src.onended?.();
        },
      };
      return src;
    },
  };

  return {
    ctx: ctx as unknown as AudioContext,
    oscillators,
    filters,
    getBufferSourceCount: () => bufferSourceCount,
  };
}

describe("Sprint 15 (v2.2.0) Barista Foley, Haptics, 3-2-1 Marimba, Time-of-Day & BT-193/194", () => {
  const originalAudioContext = globalThis.window?.AudioContext;
  let vibrateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vibrateSpy = vi.fn(() => true);
    Object.defineProperty(globalThis.navigator, "vibrate", {
      value: vibrateSpy,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (globalThis.window) {
      (globalThis.window as unknown as { AudioContext?: unknown }).AudioContext =
        originalAudioContext;
    }
    vi.restoreAllMocks();
  });

  it("synthesizes all 5 tactile foley cues with physical modal ratios, haptics, and strict mute/headless safety", () => {
    const mock = createMockAudioContext();

    // 1. Anodized Aluminum Detent Click (2.4 kHz + 850 Hz + 6ms haptic)
    expect(playDialDetentTick(mock.ctx, { enabled: true, bypassThrottle: true })).toBe(true);
    expect(vibrateSpy).toHaveBeenLastCalledWith(6);
    expect(mock.oscillators.some((o) => o.frequencies.includes(2400))).toBe(true);
    expect(mock.oscillators.some((o) => o.frequencies.includes(850))).toBe(true);
    expect(mock.filters.some((f) => f.type === "bandpass" && f.frequencies.includes(2400))).toBe(
      true,
    );

    // 2. Matte Cardstock Bag-Flip Rustle (90ms filtered pink noise + 8ms haptic)
    expect(playCardstockFlipRustle(mock.ctx, { enabled: true })).toBe(true);
    expect(vibrateSpy).toHaveBeenLastCalledWith(8);
    expect(mock.getBufferSourceCount()).toBeGreaterThanOrEqual(1);
    expect(mock.filters.some((f) => f.type === "bandpass" && f.frequencies.includes(1450))).toBe(
      true,
    );

    // 3. Passport Ink-Stamp Thud (145 Hz -> 68 Hz + paper snap + [14,22,8] haptic)
    expect(playPassportStampThud(mock.ctx, { enabled: true })).toBe(true);
    expect(vibrateSpy).toHaveBeenLastCalledWith([14, 22, 8]);
    expect(
      mock.oscillators.some((o) => o.frequencies.includes(145) && o.frequencies.includes(68)),
    ).toBe(true);

    // 4. Post-Pour TRPM5 Peak-Sweetness Bell Chime (880 Hz -> 1318.51 Hz + [10,40,12] haptic)
    expect(playSweetSpotBellChime(mock.ctx, { enabled: true })).toBe(true);
    expect(vibrateSpy).toHaveBeenLastCalledWith([10, 40, 12]);
    expect(mock.oscillators.some((o) => o.frequencies.includes(880))).toBe(true);
    expect(mock.oscillators.some((o) => Math.abs(o.frequencies[0]! - 1318.51) < 0.1)).toBe(true);

    // 5. Eyes-Free 3-2-1 Marimba Countdown Pips (G4 -> A4 -> B4, 4ms pulse on 1s)
    vibrateSpy.mockClear();
    expect(playCountdownMarimbaPip(mock.ctx, 3, { enabled: true })).toBe(true);
    expect(playCountdownMarimbaPip(mock.ctx, 2, { enabled: true })).toBe(true);
    expect(vibrateSpy).not.toHaveBeenCalled();
    expect(playCountdownMarimbaPip(mock.ctx, 1, { enabled: true })).toBe(true);
    expect(vibrateSpy).toHaveBeenCalledWith(4);

    // Zero square or sawtooth waveforms across all physical modeling oscillators
    expect(mock.oscillators.every((o) => o.type === "sine")).toBe(true);

    // Strict mute safety when enabled=false or soundMode='off'
    vibrateSpy.mockClear();
    expect(playDialDetentTick(mock.ctx, { enabled: false, bypassThrottle: true })).toBe(false);
    expect(playCardstockFlipRustle(mock.ctx, { enabled: false })).toBe(false);
    expect(playPassportStampThud(mock.ctx, { enabled: false })).toBe(false);
    expect(playSweetSpotBellChime(mock.ctx, { enabled: false })).toBe(false);
    expect(playCountdownMarimbaPip(mock.ctx, 1, { enabled: false })).toBe(false);
    expect(vibrateSpy).not.toHaveBeenCalled();

    // AudioCueController strictly honors soundMode='off'
    const audioOff = createAudioCueController("off");
    audioOff.playDialDetentTick();
    audioOff.playCardstockFlipRustle();
    audioOff.playPassportStampThud();
    audioOff.playSweetSpotBellChime();
    audioOff.playCountdownPip(1);
    expect(vibrateSpy).not.toHaveBeenCalled();
    audioOff.dispose();

    // Headless null AudioContext never throws
    expect(() => playDialDetentTick(null, { enabled: true, bypassThrottle: true })).not.toThrow();
    expect(() => playCardstockFlipRustle(null, { enabled: true })).not.toThrow();
    expect(() => playPassportStampThud(null, { enabled: true })).not.toThrow();
    expect(() => playSweetSpotBellChime(null, { enabled: true })).not.toThrow();
    expect(() => playCountdownMarimbaPip(null, 2, { enabled: true })).not.toThrow();
  });

  it("fires eyes-free 3-2-1 marimba countdown cues strictly once per second without duplicate triggers on pause/resume", () => {
    const countdownLog: Array<3 | 2 | 1> = [];
    const cueLog: string[] = [];
    let nowMs = 0;

    const audioStub = {
      getMode: () => "chime" as const,
      setMode: () => undefined,
      playCue: (kind: string) => {
        cueLog.push(kind);
      },
      playTimerTick: () => undefined,
      playDialDetentTick: () => undefined,
      playCardstockFlipRustle: () => undefined,
      playPassportStampThud: () => undefined,
      playSweetSpotBellChime: () => undefined,
      playCountdownPip: (sec: 3 | 2 | 1) => {
        countdownLog.push(sec);
      },
      playVoiceClip: () => undefined,
      speak: () => undefined,
      dispose: () => undefined,
    };

    const plan: BrewTimerPlan = {
      methodId: "v60",
      techniqueId: "standard",
      totalWaterG: 250,
      iceG: 0,
      totalTimeS: 20,
      tempC: 94,
      roastLevel: "light",
      targetEyPct: 20.5,
      targetTdsPct: 1.38,
      steps: [
        {
          index: 0,
          kind: "bloom",
          label: "Bloom",
          instruction: "Wet grounds.",
          startTimeS: 0,
          endTimeS: 10,
          pourWaterG: 50,
          cumulativeWaterG: 50,
          flowRateGps: 5,
        },
        {
          index: 1,
          kind: "pour",
          label: "Main Pour",
          instruction: "Spiral pour to 250g.",
          startTimeS: 10,
          endTimeS: 20,
          pourWaterG: 200,
          cumulativeWaterG: 250,
          flowRateGps: 5,
        },
      ],
    };

    const timer = createBrewTimer({
      initialPlan: plan,
      audio: audioStub,
      now: () => nowMs,
      tickIntervalMs: 60_000,
    });

    timer.start();
    // Advance smoothly across Step 0 end (10s): 6.5s -> 7.1s (3s) -> 7.6s (still 3s, no dupe!) -> pause/resume -> 8.2s (2s) -> 9.3s (1s) -> 10.1s (step bell!)
    for (const ms of [6500, 7100, 7600]) {
      nowMs = ms;
      timer.tick(nowMs);
    }
    expect(countdownLog).toEqual([3]);

    // Pause and resume inside the same 3s window must NEVER double-fire 3!
    nowMs = 7700;
    timer.pause();
    nowMs = 15_000;
    timer.resume();
    nowMs = 15_100; // elapsed is still 7.8s
    timer.tick(nowMs);
    expect(countdownLog).toEqual([3]);

    nowMs = 15_500; // elapsed = 8.2s -> 2s left
    timer.tick(nowMs);
    nowMs = 16_500; // elapsed = 9.2s -> 1s left
    timer.tick(nowMs);
    nowMs = 17_400; // elapsed = 10.1s -> step transition
    timer.tick(nowMs);

    expect(countdownLog).toEqual([3, 2, 1]);
    expect(cueLog).toContain("step");

    // Step 1 end (20s) also counts down 3-2-1 cleanly before finish
    nowMs = 24_500; // elapsed = 17.2s -> 3s left
    timer.tick(nowMs);
    nowMs = 25_500; // elapsed = 18.2s -> 2s left
    timer.tick(nowMs);
    nowMs = 26_500; // elapsed = 19.2s -> 1s left
    timer.tick(nowMs);
    nowMs = 27_400; // elapsed = 20.1s -> complete
    timer.tick(nowMs);

    expect(countdownLog).toEqual([3, 2, 1, 3, 2, 1]);
    expect(cueLog).toContain("finish");
    timer.dispose();
  });

  it("resolves Living Time-of-Day moods across local hours and ?tod= / ?hour= QA overrides", () => {
    expect(resolveTimeOfDayMood(7, "")).toBe("morning_sunrise");
    expect(resolveTimeOfDayMood(13, "")).toBe("midday_cafe");
    expect(resolveTimeOfDayMood(19, "")).toBe("evening_edison");
    expect(resolveTimeOfDayMood(2, "")).toBe("evening_edison");
    expect(resolveTimeOfDayMood(8, "?tod=evening_edison")).toBe("evening_edison");
    expect(resolveTimeOfDayMood(21, "?tod=morning_sunrise")).toBe("morning_sunrise");
    expect(resolveLocalHourOverride("?hour=18")).toBe(18);
    expect(resolveLocalHourOverride("?tod=evening_edison")).toBe(19);
    expect(resolveLocalHourOverride("?qa=1")).toBeNull();
  });

  it("wires BT-194 gpu3dSummary, BT-193 Quick 1-Cup xBloom zero-shelf-save, TRPM5 cooling & BTGOLD1 cross-grinder translation", async () => {
    // 1. BT-194: Stage3DBridge forwards live mobile-studio-lit diagnostics to onDiagnosticsReady
    const receivedDiags: BrewStageDiagnostics[] = [];
    const fakeHost = document.createElement("div");
    Object.defineProperty(fakeHost, "clientWidth", { value: 390, configurable: true });
    Object.defineProperty(fakeHost, "clientHeight", { value: 260, configurable: true });
    document.body.appendChild(fakeHost);

    const fakeDiag: BrewStageDiagnostics = {
      initialized: true,
      disposed: false,
      backend: "webgl2",
      viewportMode: "mobile-portrait",
      displayMode: "bar-welcome",
      cameraPreset: "auto",
      barIntentFocus: "neutral",
      canvasWidth: 390,
      canvasHeight: 260,
      quality: {
        tier: "medium",
        fpsEma: 60,
        frameMsEma: 16.6,
        viewResolution: 2,
        shadowQuality: "low",
        shadowFilter: "hard",
        shadowsEnabled: false,
        particleBudget01: 0.7,
        reducedMotion: false,
        supportsFloatColorBuffer: false,
      },
      activeMethodId: "v60",
      activePhase: "idle",
      cameraFocal: { x: 0.5, y: 0.5 },
      beanjaminGlbLoaded: true,
      beanjaminClip: "idle",
      kettleGlbLoaded: true,
      iblActive: false,
      cachedVesselCount: 1,
      gpuRenderer: "PowerVR D-Series DXT-48-1536",
      gpuVendor: "Imagination Technologies",
      depthBits: 24,
      materialMode: "mobile-studio-lit",
      shadowsActive: false,
      pixelProbePassed: true,
      activeLitMaterialCount: 0,
    };

    const bridge = createStage3DBridge({
      onDiagnosticsReady: (d) => receivedDiags.push(d),
      createStage: () =>
        ({
          attachToHost: async () => undefined,
          reparent: () => undefined,
          setPaused: () => undefined,
          setDisplayMode: () => undefined,
          updateState: () => undefined,
          setScaleReadout: () => undefined,
          setXBloomReadout: () => undefined,
          setBarIntentFocus: () => undefined,
          setCameraPreset: () => undefined,
          setHomePropTapHandler: () => undefined,
          resizeToHost: () => undefined,
          resetCamera: () => undefined,
          getDiagnostics: () => fakeDiag,
          dispose: () => undefined,
        }) as unknown as BrewStage3D,
    });
    const attachRes = await bridge.attach(fakeHost, {
      methodId: "v60",
      techniqueId: "standard",
      phase: "idle",
      progress01: 0,
      waterLevel01: 0,
      slurryBloom01: 0,
      pourFlowRate01: 0,
      tempC: 94,
      roastLevel: "light",
      extractionEyPct: 20,
      tdsPct: 1.38,
      targetEyPct: 20,
      targetTdsPct: 1.38,
      beanjaminMood: "greet",
      beanjaminLine: "",
      reducedMotion: false,
    });
    expect(attachRes.ok).toBe(true);
    expect(receivedDiags).toHaveLength(1);
    expect(receivedDiags[0]?.materialMode).toBe("mobile-studio-lit");
    bridge.dispose();
    fakeHost.remove();

    // 2. Full runtime test for BT-193, BT-194 DOM readout, TRPM5 cooling, Living Home 3D, and BTGOLD1:
    localStorage.clear();
    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // BT-194: #bt-settings-gpu-readout renders active 3D Engine summary under Build
      const gpuReadout = root.querySelector("#bt-settings-gpu-readout");
      expect(gpuReadout).not.toBeNull();
      expect(gpuReadout?.textContent).toContain("3D Engine:");

      // Living #/ 3D bar reflects active brewer methodId & timeOfDayMood
      runtime.uiActions.onSelectMethod("philips5500");
      let vm = runtime.getUiViewModel();
      expect(vm.scene3d.methodId).toBe("philips5500");
      expect(["morning_sunrise", "midday_cafe", "evening_edison"]).toContain(
        vm.scene3d.timeOfDayMood,
      );

      // BT-193: Quick 1-Cup xBloom optimization MUST NOT persist any bag to workspace.coffees!
      const shelfCountBefore = runtime.getUiViewModel().coffees.length;
      runtime.uiActions.onToggleQuickBrewMode(true);
      const sampleBag: CoffeeBag = {
        id: "ephemeral-sample-xbloom",
        coffeeId: "ephemeral-sample-xbloom",
        roaster: "Guest Roaster",
        name: "15g Panama Geisha Sample",
        origin: "Panama",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "very_high",
        bagNotes: ["Jasmine", "Bergamot"],
        finished: false,
      };
      runtime.uiActions.onOptimizeCustomBagForXBloom(sampleBag);
      vm = runtime.getUiViewModel();
      expect(vm.coffees.length).toBe(shelfCountBefore);
      expect(vm.quickBrew.active).toBe(true);
      expect(vm.quickBrew.label).toBe("15g Panama Geisha Sample");
      expect(vm.activeMethodId).toBe("xbloom");
      expect(vm.activeGrinderId).toBe("xbloom-omni");
      expect(vm.hardware.activeXBloomCard).not.toBeNull();

      // Switch to standalone grinder (Comandante C40) & test BTGOLD1: cross-grinder D50 µm import!
      runtime.uiActions.onToggleQuickBrewMode(false);
      runtime.uiActions.onSelectMethod("v60");
      runtime.uiActions.onSelectGrinder("comandante-c40");

      const compactGold = {
        v: 1,
        n: "Ethiopia Worka Gold",
        r: "Sey",
        o: "Ethiopia",
        p: "washed",
        rl: "light",
        m: "origami",
        mn: "Origami",
        t: "standard",
        d: 16,
        w: 256,
        tf: 206,
        s: 185,
        um: 620,
        rt: "5 / 5",
        nt: ["Jasmine", "Peach"],
      };
      const b64 = btoa(JSON.stringify(compactGold))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      const importRes = runtime.uiActions.onImportGoldRecipeCode(`BTGOLD1:${b64}`);
      expect(importRes.ok).toBe(true);
      expect(importRes.grindLabel).toBeTruthy();
      expect(importRes.message).toContain("620 µm");
      expect(importRes.message).toContain("Comandante C40");
      vm = runtime.getUiViewModel();
      expect(vm.activeMethodId).toBe("origami");
      expect(vm.targetWaterG).toBe(256);
      expect(vm.activeRecipe?.doseG).toBe(16);

      // Invalid BTGOLD1 code fails gracefully without crashing
      const badRes = runtime.uiActions.onImportGoldRecipeCode("not-a-valid-code");
      expect(badRes.ok).toBe(false);

      // Core CRC32-verified BTGOLD1:<b64> activeGoldShareCode round-trips onto Fellow Ode Gen 2
      const crcCode = runtime.getUiViewModel().activeGoldShareCode;
      expect(crcCode).toMatch(/^BTGOLD1:[A-Za-z0-9._-]+$/i);
      runtime.uiActions.onSelectGrinder("fellow-ode-gen2");
      const crcImport = runtime.uiActions.onImportGoldRecipeCode(crcCode!);
      expect(crcImport.ok).toBe(true);
      expect(crcImport.message).toContain("Fellow Ode");
      // Tampered payload/CRC is rejected cleanly
      const rawBody = crcCode!.slice("BTGOLD1:".length);
      const padded = rawBody.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((rawBody.length + 3) % 4);
      const tamperedObj = JSON.parse(atob(padded)) as Record<string, unknown>;
      tamperedObj.c = "deadbeef";
      const tamperedB64 = btoa(JSON.stringify(tamperedObj))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      expect(runtime.uiActions.onImportGoldRecipeCode(`BTGOLD1:${tamperedB64}`).ok).toBe(false);

      // Concierge, Joy-per-Dollar Hall of Fame, Tasting Passport Stamps, and Salami lesson are live on VM
      vm = runtime.getUiViewModel();
      expect(vm.morningConciergeReport.timeOfDayMood).toBeTruthy();
      expect(Array.isArray(vm.joyPerDollarHallOfFame)).toBe(true);
      expect(Array.isArray(vm.tastingPassportStamps)).toBe(true);
      expect(vm.salamiSplitPourLesson.cups).toHaveLength(3);

      // Post-Pour Peak-Sweetness Cooling Clock + Sip Notes carry-forward & reset
      runtime.uiActions.onRecordPostPourSip("warm", 141);
      expect(runtime.getUiViewModel().postPourSipNotes).toContain("warm");
      expect(runtime.getUiViewModel().toast?.text).toContain("Peak-sweetness sip noted");
      expect(runtime.getUiViewModel().toast?.text).not.toContain("TRPM5");
      runtime.uiActions.onCoolingSweetSpotChime();
      expect(runtime.store.getState().coolingSweetSpotChimed).toBe(true);
      runtime.uiActions.onTimerReset();
      expect(runtime.getUiViewModel().postPourSipNotes).toEqual([]);
    } finally {
      runtime.dispose();
      root.remove();
    }
  });
});
