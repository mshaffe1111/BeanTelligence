import type { SoundMode } from "../core/index.ts";
import {
  playCardstockFlipRustle,
  playCountdownMarimbaPip,
  playDialDetentTick,
  playPassportStampThud,
  playSweetSpotBellChime,
} from "./audio/baristaFoley.ts";
import type { CountdownMarimbaSecond } from "./audio/baristaFoley.ts";

export type BrewCueKind = "step" | "bloom" | "finish" | "alert" | "click";
export type { CountdownMarimbaSecond };

export const BEANJAMIN_VOICE_CLIPS = [
  "welcome",
  "bloom",
  "pour_next",
  "swirl",
  "drawdown",
  "brew_done",
  "cup_saved",
  "dialed_in",
  "ai_filled",
  "save_loaded",
] as const;

export type BeanjaminVoiceClip = (typeof BEANJAMIN_VOICE_CLIPS)[number];

export interface AudioCueController {
  getMode(): SoundMode;
  setMode(mode: SoundMode): void;
  playCue(kind: BrewCueKind): void;
  playTimerTick(): void;
  playDialDetentTick(): void;
  playCardstockFlipRustle(): void;
  playPassportStampThud(): void;
  playSweetSpotBellChime(): void;
  playCountdownPip(secondsRemaining: CountdownMarimbaSecond): void;
  playVoiceClip(clip: BeanjaminVoiceClip, fallbackText?: string): void;
  speak(text: string): void;
  dispose(): void;
}

interface AcousticPartial {
  readonly ratio: number;
  readonly gain: number;
  readonly decayS: number;
}

interface AcousticNoteSpec {
  readonly frequencyHz: number;
  readonly delayS: number;
  readonly attackS: number;
  readonly peakGain: number;
  readonly lowpassHz: number;
  readonly partials: readonly AcousticPartial[];
}

/**
 * Physically modeled idiophone modal ratios (pure additive sine partials, zero square/sawtooth):
 * - Marimba wooden bar modes: 1 : 3.97 : 9.20 (fast-decaying upper bar overtones)
 * - Ceramic café bell modes:  1 : 2.756 : 5.404 (warm glazed resonance)
 */
const MARIMBA_PARTIALS: readonly AcousticPartial[] = [
  { ratio: 1.0, gain: 1.0, decayS: 0.34 },
  { ratio: 3.97, gain: 0.24, decayS: 0.14 },
  { ratio: 9.2, gain: 0.06, decayS: 0.055 },
];

const CERAMIC_BELL_PARTIALS: readonly AcousticPartial[] = [
  { ratio: 1.0, gain: 1.0, decayS: 0.52 },
  { ratio: 2.756, gain: 0.32, decayS: 0.24 },
  { ratio: 5.404, gain: 0.09, decayS: 0.11 },
];

const WOOD_CLICK_PARTIALS: readonly AcousticPartial[] = [
  { ratio: 1.0, gain: 1.0, decayS: 0.041 },
  { ratio: 2.82, gain: 0.35, decayS: 0.018 },
];

const ACOUSTIC_CUE_VOICINGS: Record<BrewCueKind, readonly AcousticNoteSpec[]> = {
  // Subtle 45ms low-volume warm wooden-bezel detent for timer Start / Pause / Resume
  click: [
    {
      frequencyHz: 420,
      delayS: 0,
      attackS: 0.003,
      peakGain: 0.032,
      lowpassHz: 1850,
      partials: WOOD_CLICK_PARTIALS,
    },
  ],
  // Warm marimba step transition: C5 -> gentle G5 fifth shimmer
  step: [
    {
      frequencyHz: 523.25,
      delayS: 0,
      attackS: 0.005,
      peakGain: 0.068,
      lowpassHz: 2600,
      partials: MARIMBA_PARTIALS,
    },
    {
      frequencyHz: 783.99,
      delayS: 0.055,
      attackS: 0.006,
      peakGain: 0.042,
      lowpassHz: 2400,
      partials: MARIMBA_PARTIALS,
    },
  ],
  // Warm ceramic bloom bell: D5 -> A5 open fifth
  bloom: [
    {
      frequencyHz: 587.33,
      delayS: 0,
      attackS: 0.005,
      peakGain: 0.065,
      lowpassHz: 2900,
      partials: CERAMIC_BELL_PARTIALS,
    },
    {
      frequencyHz: 880.0,
      delayS: 0.07,
      attackS: 0.006,
      peakGain: 0.045,
      lowpassHz: 2700,
      partials: CERAMIC_BELL_PARTIALS,
    },
  ],
  // Brew Complete warm fanfare: ascending fifth + major ninth (C5 -> G5 -> D6)
  finish: [
    {
      frequencyHz: 523.25,
      delayS: 0,
      attackS: 0.005,
      peakGain: 0.066,
      lowpassHz: 3100,
      partials: CERAMIC_BELL_PARTIALS,
    },
    {
      frequencyHz: 783.99,
      delayS: 0.095,
      attackS: 0.005,
      peakGain: 0.06,
      lowpassHz: 3100,
      partials: CERAMIC_BELL_PARTIALS,
    },
    {
      frequencyHz: 1174.66,
      delayS: 0.195,
      attackS: 0.006,
      peakGain: 0.052,
      lowpassHz: 3200,
      partials: [
        { ratio: 1.0, gain: 1.0, decayS: 0.72 },
        { ratio: 2.756, gain: 0.24, decayS: 0.32 },
        { ratio: 5.404, gain: 0.06, decayS: 0.14 },
      ],
    },
  ],
  // Gentle warm double-tap alert (A4 -> F4)
  alert: [
    {
      frequencyHz: 440.0,
      delayS: 0,
      attackS: 0.005,
      peakGain: 0.06,
      lowpassHz: 2200,
      partials: MARIMBA_PARTIALS,
    },
    {
      frequencyHz: 349.23,
      delayS: 0.09,
      attackS: 0.005,
      peakGain: 0.055,
      lowpassHz: 2000,
      partials: MARIMBA_PARTIALS,
    },
  ],
};

function safeDisconnect(node: { disconnect?: () => void } | null | undefined): void {
  if (!node || typeof node.disconnect !== "function") return;
  try {
    node.disconnect();
  } catch {
    // Ignore already-disconnected audio node
  }
}

function scheduleAcousticNote(ctx: AudioContext, note: AcousticNoteSpec, baseTime: number): void {
  const startAt = baseTime + note.delayS;
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(note.peakGain, startAt);

  let filterNode: BiquadFilterNode | null = null;
  let destinationNode: AudioNode = ctx.destination;
  if (typeof ctx.createBiquadFilter === "function") {
    filterNode = ctx.createBiquadFilter();
    filterNode.type = "lowpass";
    filterNode.frequency.setValueAtTime(note.lowpassHz, startAt);
    filterNode.Q.setValueAtTime(0.7, startAt);
    filterNode.connect(ctx.destination);
    destinationNode = filterNode;
  }
  masterGain.connect(destinationNode);

  let activePartials = 0;

  for (const partial of note.partials) {
    const partialFreq = note.frequencyHz * partial.ratio;
    // Skip any upper partial above Nyquist safety ceiling (14 kHz)
    if (partialFreq > 14000) continue;

    const osc = ctx.createOscillator();
    const partialGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(partialFreq, startAt);

    // Click-free micro-attack (3-6ms linear ramp) followed by physical exponential decay
    const peakTime = startAt + note.attackS;
    const endTime = peakTime + partial.decayS;
    partialGain.gain.setValueAtTime(0.0001, startAt);
    if (typeof partialGain.gain.linearRampToValueAtTime === "function") {
      partialGain.gain.linearRampToValueAtTime(Math.max(0.0002, partial.gain), peakTime);
    } else {
      partialGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, partial.gain), peakTime);
    }
    partialGain.gain.exponentialRampToValueAtTime(0.0001, endTime);

    activePartials += 1;
    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(partialGain);
      activePartials -= 1;
      if (activePartials <= 0) {
        safeDisconnect(masterGain);
        safeDisconnect(filterNode);
      }
    };

    osc.connect(partialGain);
    partialGain.connect(masterGain);
    osc.start(startAt);
    osc.stop(endTime + 0.015);
  }

  if (activePartials === 0) {
    safeDisconnect(masterGain);
    safeDisconnect(filterNode);
  }
}

export function createAudioCueController(initialMode: SoundMode = "chime"): AudioCueController {
  let mode: SoundMode = initialMode;
  let audioCtx: AudioContext | null = null;
  let activeVoiceEl: HTMLAudioElement | null = null;
  const clipCache = new Map<BeanjaminVoiceClip, HTMLAudioElement>();

  const ensureContext = (): AudioContext | null => {
    if (audioCtx && audioCtx.state !== "closed") return audioCtx;
    audioCtx = null;
    const AudioCtor = globalThis.window?.AudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
      return audioCtx;
    } catch {
      return null;
    }
  };

  const stopActiveVoice = (): void => {
    if (activeVoiceEl) {
      activeVoiceEl.pause();
      activeVoiceEl.currentTime = 0;
      activeVoiceEl = null;
    }
    globalThis.window?.speechSynthesis?.cancel();
  };

  const speakFallback = (text: string): void => {
    if (mode !== "voice") return;
    const synth = globalThis.window?.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1;
    synth.speak(utterance);
  };

  return {
    getMode(): SoundMode {
      return mode;
    },
    setMode(nextMode: SoundMode): void {
      mode = nextMode;
      if (mode !== "voice") {
        stopActiveVoice();
      }
    },
    playCue(kind: BrewCueKind): void {
      if (mode === "off") return;
      const ctx = ensureContext();
      if (!ctx) return;
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        void Promise.resolve(ctx.resume()).catch(() => undefined);
      }
      const now = ctx.currentTime;
      const notes = ACOUSTIC_CUE_VOICINGS[kind];
      for (const note of notes) {
        try {
          scheduleAcousticNote(ctx, note, now);
        } catch {
          // Never throw uncaught audio errors on revoked or restricted browser audio contexts
        }
      }
    },
    playTimerTick(): void {
      if (mode === "off") return;
      this.playCue("click");
    },
    playDialDetentTick(): void {
      if (mode === "off") return;
      playDialDetentTick(ensureContext(), { enabled: true });
    },
    playCardstockFlipRustle(): void {
      if (mode === "off") return;
      playCardstockFlipRustle(ensureContext(), { enabled: true });
    },
    playPassportStampThud(): void {
      if (mode === "off") return;
      playPassportStampThud(ensureContext(), { enabled: true });
    },
    playSweetSpotBellChime(): void {
      if (mode === "off") return;
      playSweetSpotBellChime(ensureContext(), { enabled: true });
    },
    playCountdownPip(secondsRemaining: CountdownMarimbaSecond): void {
      if (mode === "off") return;
      playCountdownMarimbaPip(ensureContext(), secondsRemaining, { enabled: true });
    },
    playVoiceClip(clip: BeanjaminVoiceClip, fallbackText?: string): void {
      if (mode !== "voice") return;
      stopActiveVoice();

      const AudioCtor = globalThis.window?.Audio;
      if (!AudioCtor) {
        if (fallbackText) speakFallback(fallbackText);
        return;
      }

      let el = clipCache.get(clip);
      if (!el) {
        el = new AudioCtor(`./audio/beanjamin/${clip}.mp3`);
        el.preload = "auto";
        clipCache.set(clip, el);
      }

      activeVoiceEl = el;
      el.currentTime = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === "function") {
        void playPromise.catch(() => {
          if (fallbackText) speakFallback(fallbackText);
        });
      }
    },
    speak(text: string): void {
      speakFallback(text);
    },
    dispose(): void {
      stopActiveVoice();
      clipCache.clear();
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    },
  };
}
