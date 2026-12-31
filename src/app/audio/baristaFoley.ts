/**
 * BeanTelligence Sprint 15 (v2.2.0) — Tactile Barista Foley Audio & Micro-Haptics
 *
 * Zero-asset procedural physical-modeling WebAudio synthesis + safe `navigator.vibrate?.()`
 * micro-haptics honoring `soundMode !== 'off'` and gracefully no-oping in headless / restricted
 * audio contexts (zero square/sawtooth waves, zero external file fetches, zero node leaks).
 */

export interface BaristaFoleyOptions {
  readonly enabled?: boolean;
  readonly haptic?: boolean;
  readonly bypassThrottle?: boolean;
}

export type CountdownMarimbaSecond = 3 | 2 | 1;

interface FoleyPartial {
  readonly ratio: number;
  readonly gain: number;
  readonly decayS: number;
}

const MARIMBA_COUNTDOWN_PARTIALS: readonly FoleyPartial[] = [
  { ratio: 1.0, gain: 1.0, decayS: 0.18 },
  { ratio: 3.97, gain: 0.22, decayS: 0.085 },
  { ratio: 9.2, gain: 0.05, decayS: 0.032 },
];

const SWEET_SPOT_BELL_PARTIALS: readonly FoleyPartial[] = [
  { ratio: 1.0, gain: 1.0, decayS: 0.62 },
  { ratio: 2.756, gain: 0.28, decayS: 0.28 },
  { ratio: 5.404, gain: 0.07, decayS: 0.12 },
];

const COUNTDOWN_FREQ_HZ: Record<CountdownMarimbaSecond, number> = {
  3: 392.0, // G4
  2: 440.0, // A4
  1: 493.88, // B4 -> resolves cleanly up to C5 step transition bell!
};

let lastDialDetentMs = 0;

function safeDisconnect(node: { disconnect?: () => void } | null | undefined): void {
  if (!node || typeof node.disconnect !== "function") return;
  try {
    node.disconnect();
  } catch {
    // Ignore already-disconnected audio nodes
  }
}

function triggerMicroHaptic(pattern: number | readonly number[], allowHaptic: boolean): boolean {
  if (!allowHaptic) return false;
  const nav = globalThis.navigator as
    | (Navigator & { vibrate?: (p: number | number[]) => boolean })
    | undefined;
  if (!nav || typeof nav.vibrate !== "function") return false;
  try {
    const arg = typeof pattern === "number" ? pattern : [...pattern];
    return Boolean(nav.vibrate(arg));
  } catch {
    return false;
  }
}

function ensureRunningContext(ctx: AudioContext | null): AudioContext | null {
  if (!ctx || ctx.state === "closed") return null;
  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    void Promise.resolve(ctx.resume()).catch(() => undefined);
  }
  return ctx;
}

/**
 * Generates a velvety Paul Kellet 3-pole pink-noise mono AudioBuffer for tactile cardstock
 * & paper-impact foley without shipping external WAV/MP3 files.
 */
function createFilteredNoiseBuffer(
  ctx: AudioContext,
  durationS: number,
  pinkWeight: boolean,
): AudioBuffer | null {
  if (typeof ctx.createBuffer !== "function") return null;
  const sampleRate = Math.max(8000, Math.min(96000, ctx.sampleRate || 44100));
  const length = Math.max(32, Math.round(sampleRate * durationS));
  try {
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic lightweight PRNG (xorshift32) for consistent velvet grain across browsers
    let seed = 0x5f3759df;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const white = ((seed >>> 0) / 0xffffffff) * 2 - 1;
      if (pinkWeight) {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
      } else {
        data[i] = white * 0.45;
      }
    }
    return buffer;
  } catch {
    return null;
  }
}

function scheduleModalBell(
  ctx: AudioContext,
  frequencyHz: number,
  startAt: number,
  peakGain: number,
  lowpassHz: number,
  partials: readonly FoleyPartial[],
  attackS = 0.004,
): void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(peakGain, startAt);

  let filter: BiquadFilterNode | null = null;
  let dest: AudioNode = ctx.destination;
  if (typeof ctx.createBiquadFilter === "function") {
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(lowpassHz, startAt);
    filter.Q.setValueAtTime(0.7, startAt);
    filter.connect(ctx.destination);
    dest = filter;
  }
  master.connect(dest);

  let remaining = 0;
  for (const partial of partials) {
    const freq = frequencyHz * partial.ratio;
    if (freq > 14000) continue;
    const osc = ctx.createOscillator();
    const pGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startAt);

    const peakAt = startAt + attackS;
    const endAt = peakAt + partial.decayS;
    pGain.gain.setValueAtTime(0.0001, startAt);
    if (typeof pGain.gain.linearRampToValueAtTime === "function") {
      pGain.gain.linearRampToValueAtTime(Math.max(0.0002, partial.gain), peakAt);
    } else {
      pGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, partial.gain), peakAt);
    }
    pGain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    remaining += 1;
    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(pGain);
      remaining -= 1;
      if (remaining <= 0) {
        safeDisconnect(master);
        safeDisconnect(filter);
      }
    };

    osc.connect(pGain);
    pGain.connect(master);
    osc.start(startAt);
    osc.stop(endAt + 0.015);
  }

  if (remaining === 0) {
    safeDisconnect(master);
    safeDisconnect(filter);
  }
}

/**
 * 1. Anodized Aluminum Detent Click (`4ms` filtered bandpass impulse at `2.4 kHz` + `850 Hz`
 * machined housing body + `6ms` haptic pulse) for rotary grinder dials & tactile steppers.
 */
export function playDialDetentTick(
  ctx: AudioContext | null,
  options: BaristaFoleyOptions = {},
): boolean {
  if (options.enabled === false) return false;
  const nowMs = Date.now();
  if (!options.bypassThrottle && nowMs - lastDialDetentMs < 18) {
    return false;
  }
  lastDialDetentMs = nowMs;

  const vibrated = triggerMicroHaptic(6, options.haptic !== false);
  const audioCtx = ensureRunningContext(ctx);
  if (!audioCtx) return vibrated;

  try {
    const startAt = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.048, startAt);

    let filter: BiquadFilterNode | null = null;
    if (typeof audioCtx.createBiquadFilter === "function") {
      filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2400, startAt);
      filter.Q.setValueAtTime(1.6, startAt);
      filter.connect(audioCtx.destination);
      master.connect(filter);
    } else {
      master.connect(audioCtx.destination);
    }

    // Crisp 4ms aluminum snap (2.4 kHz)
    const snapOsc = audioCtx.createOscillator();
    const snapGain = audioCtx.createGain();
    snapOsc.type = "sine";
    snapOsc.frequency.setValueAtTime(2400, startAt);
    snapGain.gain.setValueAtTime(0.0001, startAt);
    if (typeof snapGain.gain.linearRampToValueAtTime === "function") {
      snapGain.gain.linearRampToValueAtTime(1.0, startAt + 0.0006);
    }
    snapGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.0046);
    snapOsc.connect(snapGain);
    snapGain.connect(master);

    // Warm machined collar body (850 Hz) directly into destination
    const bodyOsc = audioCtx.createOscillator();
    const bodyGain = audioCtx.createGain();
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(850, startAt);
    bodyGain.gain.setValueAtTime(0.0001, startAt);
    if (typeof bodyGain.gain.linearRampToValueAtTime === "function") {
      bodyGain.gain.linearRampToValueAtTime(0.026, startAt + 0.0006);
    }
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.007);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(audioCtx.destination);

    let active = 2;
    const cleanup = (): void => {
      active -= 1;
      if (active <= 0) {
        safeDisconnect(snapOsc);
        safeDisconnect(snapGain);
        safeDisconnect(bodyOsc);
        safeDisconnect(bodyGain);
        safeDisconnect(master);
        safeDisconnect(filter);
      }
    };
    snapOsc.onended = cleanup;
    bodyOsc.onended = cleanup;

    snapOsc.start(startAt);
    snapOsc.stop(startAt + 0.01);
    bodyOsc.start(startAt);
    bodyOsc.stop(startAt + 0.012);
    return true;
  } catch {
    return vibrated;
  }
}

/**
 * 2. Matte Cardstock Bag-Flip Rustle (`90ms` velvet-filtered pink-noise paper whoosh)
 * when flipping the 3D Coffee Bag (`rotateY(180deg)`) or peeling the Blind Sip gold foil seal.
 */
export function playCardstockFlipRustle(
  ctx: AudioContext | null,
  options: BaristaFoleyOptions = {},
): boolean {
  if (options.enabled === false) return false;
  const vibrated = triggerMicroHaptic(8, options.haptic !== false);
  const audioCtx = ensureRunningContext(ctx);
  if (!audioCtx) return vibrated;

  try {
    const startAt = audioCtx.currentTime;
    const durationS = 0.09;
    const noiseBuf = createFilteredNoiseBuffer(audioCtx, durationS, true);

    if (noiseBuf && typeof audioCtx.createBufferSource === "function") {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuf;

      const env = audioCtx.createGain();
      env.gain.setValueAtTime(0.0001, startAt);
      if (typeof env.gain.linearRampToValueAtTime === "function") {
        env.gain.linearRampToValueAtTime(0.068, startAt + 0.016);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationS);

      let band: BiquadFilterNode | null = null;
      if (typeof audioCtx.createBiquadFilter === "function") {
        band = audioCtx.createBiquadFilter();
        band.type = "bandpass";
        band.frequency.setValueAtTime(1450, startAt);
        band.frequency.exponentialRampToValueAtTime(920, startAt + durationS);
        band.Q.setValueAtTime(1.15, startAt);
        src.connect(band);
        band.connect(env);
      } else {
        src.connect(env);
      }
      env.connect(audioCtx.destination);
      src.onended = () => {
        safeDisconnect(src);
        safeDisconnect(band);
        safeDisconnect(env);
      };
      src.start(startAt);
      src.stop(startAt + durationS + 0.01);
      return true;
    }

    // Fallback when running under minimal mocked AudioContext without AudioBufferSource
    scheduleModalBell(
      audioCtx,
      620,
      startAt,
      0.022,
      1600,
      [{ ratio: 1.0, gain: 1.0, decayS: 0.085 }],
      0.01,
    );
    return true;
  } catch {
    return vibrated;
  }
}

/**
 * 3. Passport Ink-Stamp Thud (`55ms` low-mid wooden-handle thump `145 Hz -> 68 Hz`
 * + crisp paper snap) when logging a Café Drink, locking a Gold Recipe, or exporting a card.
 */
export function playPassportStampThud(
  ctx: AudioContext | null,
  options: BaristaFoleyOptions = {},
): boolean {
  if (options.enabled === false) return false;
  const vibrated = triggerMicroHaptic([14, 22, 8], options.haptic !== false);
  const audioCtx = ensureRunningContext(ctx);
  if (!audioCtx) return vibrated;

  try {
    const startAt = audioCtx.currentTime;
    const thudDurS = 0.055;

    // Wooden-handle low-mid thud (145 Hz -> 68 Hz)
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, startAt);
    osc.frequency.exponentialRampToValueAtTime(68, startAt + thudDurS);

    gain.gain.setValueAtTime(0.0001, startAt);
    if (typeof gain.gain.linearRampToValueAtTime === "function") {
      gain.gain.linearRampToValueAtTime(0.095, startAt + 0.003);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + thudDurS);

    let lowpass: BiquadFilterNode | null = null;
    if (typeof audioCtx.createBiquadFilter === "function") {
      lowpass = audioCtx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.setValueAtTime(420, startAt);
      lowpass.Q.setValueAtTime(0.85, startAt);
      osc.connect(gain);
      gain.connect(lowpass);
      lowpass.connect(audioCtx.destination);
    } else {
      osc.connect(gain);
      gain.connect(audioCtx.destination);
    }

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(gain);
      safeDisconnect(lowpass);
    };
    osc.start(startAt);
    osc.stop(startAt + thudDurS + 0.015);

    // Crisp paper-impact snap (+4ms)
    const snapBuf = createFilteredNoiseBuffer(audioCtx, 0.016, false);
    if (snapBuf && typeof audioCtx.createBufferSource === "function") {
      const snapSrc = audioCtx.createBufferSource();
      snapSrc.buffer = snapBuf;
      const snapEnv = audioCtx.createGain();
      const snapAt = startAt + 0.004;
      snapEnv.gain.setValueAtTime(0.0001, snapAt);
      if (typeof snapEnv.gain.linearRampToValueAtTime === "function") {
        snapEnv.gain.linearRampToValueAtTime(0.042, snapAt + 0.002);
      }
      snapEnv.gain.exponentialRampToValueAtTime(0.0001, snapAt + 0.015);

      let snapFilter: BiquadFilterNode | null = null;
      if (typeof audioCtx.createBiquadFilter === "function") {
        snapFilter = audioCtx.createBiquadFilter();
        snapFilter.type = "bandpass";
        snapFilter.frequency.setValueAtTime(1850, snapAt);
        snapFilter.Q.setValueAtTime(1.4, snapAt);
        snapSrc.connect(snapFilter);
        snapFilter.connect(snapEnv);
      } else {
        snapSrc.connect(snapEnv);
      }
      snapEnv.connect(audioCtx.destination);
      snapSrc.onended = () => {
        safeDisconnect(snapSrc);
        safeDisconnect(snapFilter);
        safeDisconnect(snapEnv);
      };
      snapSrc.start(snapAt);
      snapSrc.stop(snapAt + 0.02);
    }

    return true;
  } catch {
    return vibrated;
  }
}

/**
 * 4. Gentle Acoustic Harmonic Bell when the Post-Pour `TRPM5` Cooling-Cup Clock crosses
 * into `<= 145°F` peak sweet perception (warm A5 -> E6 glazed-ceramic shimmer).
 */
export function playSweetSpotBellChime(
  ctx: AudioContext | null,
  options: BaristaFoleyOptions = {},
): boolean {
  if (options.enabled === false) return false;
  const vibrated = triggerMicroHaptic([10, 40, 12], options.haptic !== false);
  const audioCtx = ensureRunningContext(ctx);
  if (!audioCtx) return vibrated;

  try {
    const startAt = audioCtx.currentTime;
    scheduleModalBell(audioCtx, 880.0, startAt, 0.052, 3200, SWEET_SPOT_BELL_PARTIALS, 0.005);
    scheduleModalBell(
      audioCtx,
      1318.51,
      startAt + 0.11,
      0.044,
      3400,
      SWEET_SPOT_BELL_PARTIALS,
      0.006,
    );
    return true;
  } catch {
    return vibrated;
  }
}

/**
 * 5. Eyes-Free `3-2-1` Pitched Marimba Pour-Step Countdown Cue (`G4 -> A4 -> B4`)
 * preparing the barista for the next pour or step transition without staring at the screen.
 */
export function playCountdownMarimbaPip(
  ctx: AudioContext | null,
  secondsRemaining: CountdownMarimbaSecond,
  options: BaristaFoleyOptions = {},
): boolean {
  if (options.enabled === false) return false;
  const vibrated =
    secondsRemaining === 1 ? triggerMicroHaptic(4, options.haptic !== false) : false;
  const audioCtx = ensureRunningContext(ctx);
  if (!audioCtx) return vibrated;

  try {
    const freq = COUNTDOWN_FREQ_HZ[secondsRemaining];
    scheduleModalBell(
      audioCtx,
      freq,
      audioCtx.currentTime,
      secondsRemaining === 1 ? 0.05 : 0.042,
      2200,
      MARIMBA_COUNTDOWN_PARTIALS,
      0.004,
    );
    return true;
  } catch {
    return vibrated;
  }
}
