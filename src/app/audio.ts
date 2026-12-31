import type { SoundMode } from "../core/index.ts";

export type BrewCueKind = "step" | "bloom" | "finish" | "alert";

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
  playVoiceClip(clip: BeanjaminVoiceClip, fallbackText?: string): void;
  speak(text: string): void;
  dispose(): void;
}

const CUE_PROFILES: Record<BrewCueKind, readonly [number, number]> = {
  step: [523.25, 0.12],
  bloom: [659.25, 0.16],
  finish: [783.99, 0.24],
  alert: [440, 0.14],
};

export function createAudioCueController(initialMode: SoundMode = "chime"): AudioCueController {
  let mode: SoundMode = initialMode;
  let audioCtx: AudioContext | null = null;
  let activeVoiceEl: HTMLAudioElement | null = null;
  const clipCache = new Map<BeanjaminVoiceClip, HTMLAudioElement>();

  const ensureContext = (): AudioContext | null => {
    if (audioCtx) return audioCtx;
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
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      const [frequency, duration] = CUE_PROFILES[kind];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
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
