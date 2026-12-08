import type { SoundState, ToolId } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";

/**
 * Soft workshop sounds, synthesized with the Web Audio API (no audio files to license). The same
 * sounds for everyone. Feedback asymmetry (PRD §5.7): only required building steps have sounds of
 * their own (each tool, then a small chime). Every voluntary, measured behavior is plain: tidying
 * (a tool on a hook, a tin closed, scraps binned or swept) and making request items play the one
 * "drop" sound any placement plays; sanding plays none.
 */
export type Cue =
  /** Any placement: a tool, a scrap or the ridge piece put down anywhere, a tin opened or closed. */
  | { kind: "drop" }
  /** A required building step done with this tool (the toy only; request items are plain drops). */
  | { kind: "build"; tool: ToolId }
  /** A color chosen for a toy part. */
  | { kind: "paint" }
  /** Test pressed. */
  | { kind: "test" }
  /** The festival begins. */
  | { kind: "festival" }
  /** The train set: horn and the engine setting off. */
  | { kind: "horn" }
  | { kind: "chuff" };

export const soundPrefs = createStore<{ on: boolean; setOn: (on: boolean) => void }>()((set) => ({
  on: true,
  setOn: (on) => set({ on }),
}));

/** The sound state for session_start (a covariate; changes are logged as `sound_toggle`). */
export function soundState(): SoundState {
  return { all: soundPrefs.getState().on };
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

/** Deterministic noise (a tiny LCG): sound needs no randomness, and the platform PRNG is banned here. */
function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise) return noise;
  const len = ac.sampleRate;
  noise = ac.createBuffer(1, len, ac.sampleRate);
  const data = noise.getChannelData(0);
  let x = 31337;
  for (let i = 0; i < len; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (x / 0x3fffffff - 1) * 0.6;
  }
  return noise;
}

interface Burst {
  at?: number;
  freq: number;
  q: number;
  dur: number;
  gain: number;
  type?: BiquadFilterType;
}
function burst(ac: AudioContext, o: Burst) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const f = ac.createBiquadFilter();
  f.type = o.type ?? "bandpass";
  f.frequency.value = o.freq;
  f.Q.value = o.q;
  const g = ac.createGain();
  const t = ac.currentTime + (o.at ?? 0);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t, ((o.at ?? 0) * 3.7 + o.freq / 1000) % 0.8);
  src.stop(t + o.dur + 0.05);
}

interface Tone {
  at?: number;
  freq: number;
  to?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
}
function tone(ac: AudioContext, o: Tone) {
  const osc = ac.createOscillator();
  osc.type = o.type ?? "sine";
  const t = ac.currentTime + (o.at ?? 0);
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** The small chime that ends every building step (after the tool's own sound). */
function chime(ac: AudioContext, at: number) {
  tone(ac, { at, freq: 784, dur: 0.22, gain: 0.05 });
  tone(ac, { at: at + 0.07, freq: 1175, dur: 0.28, gain: 0.04 });
}

const TOOL_SOUNDS: Record<ToolId, (ac: AudioContext) => number> = {
  saw: (ac) => {
    for (let i = 0; i < 3; i++) burst(ac, { at: i * 0.11, freq: 2600 - i * 200, q: 1.2, dur: 0.09, gain: 0.09 });
    return 0.34;
  },
  hammer: (ac) => {
    for (const at of [0, 0.15]) {
      tone(ac, { at, freq: 150, to: 90, dur: 0.09, gain: 0.16, type: "triangle" });
      burst(ac, { at, freq: 1500, q: 2.5, dur: 0.05, gain: 0.08 });
    }
    return 0.28;
  },
  screwdriver: (ac) => {
    for (let i = 0; i < 4; i++) burst(ac, { at: i * 0.055, freq: 3200, q: 5, dur: 0.025, gain: 0.07 });
    return 0.26;
  },
  clamp: (ac) => {
    for (let i = 0; i < 3; i++) burst(ac, { at: i * 0.07, freq: 2400, q: 4, dur: 0.03, gain: 0.06 });
    tone(ac, { at: 0.2, freq: 180, dur: 0.1, gain: 0.1, type: "triangle" });
    return 0.3;
  },
  brush: (ac) => {
    burst(ac, { freq: 1500, q: 0.5, dur: 0.22, gain: 0.05 });
    return 0.2;
  },
  sanding_block: (ac) => {
    burst(ac, { freq: 2000, q: 0.7, dur: 0.15, gain: 0.04 });
    return 0.16;
  },
};

function play(ac: AudioContext, cue: Cue) {
  switch (cue.kind) {
    case "drop": // a soft wooden tap: the same for every placement
      tone(ac, { freq: 200, dur: 0.07, gain: 0.07, type: "triangle" });
      burst(ac, { freq: 1100, q: 2, dur: 0.04, gain: 0.03 });
      break;
    case "build":
      chime(ac, TOOL_SOUNDS[cue.tool](ac));
      break;
    case "paint":
      burst(ac, { freq: 700, q: 0.8, dur: 0.12, gain: 0.05, type: "lowpass" });
      tone(ac, { at: 0.03, freq: 523, dur: 0.12, gain: 0.035 });
      break;
    case "test":
      [523, 659, 784].forEach((freq, i) => tone(ac, { at: i * 0.09, freq, dur: 0.2, gain: 0.05 }));
      break;
    case "festival":
      [523, 659, 784, 1047].forEach((freq, i) => tone(ac, { at: i * 0.12, freq, dur: 0.35, gain: 0.045 }));
      break;
    case "horn":
      tone(ac, { freq: 440, dur: 0.38, gain: 0.05, type: "square" });
      tone(ac, { freq: 554, dur: 0.38, gain: 0.04, type: "square" });
      break;
    case "chuff":
      for (let i = 0; i < 4; i++) burst(ac, { at: i * 0.16, freq: 500, q: 0.6, dur: 0.12, gain: 0.05, type: "lowpass" });
      break;
  }
}

/** Plays a cue (if sound is on and the browser has Web Audio). Never throws: sound must never break the game. */
export function playCue(cue: Cue): void {
  if (!soundPrefs.getState().on) return;
  const ac = context();
  if (!ac) return;
  try {
    if (ac.state === "suspended") void ac.resume();
    play(ac, cue);
  } catch {
    /* ignore */
  }
}
