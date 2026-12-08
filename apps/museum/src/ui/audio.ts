import type { SoundState } from "@little-worlds/schema";
import { create } from "zustand";

/**
 * Soft, optional audio synthesized with the Web Audio API (no audio files to license).
 * The same sounds play in every mode and for every artwork: feedback never differs by choice.
 * Effects default on, ambient room tone ("music") default off.
 */
export type Sfx = "open" | "close" | "place" | "select" | "toggle" | "door";

interface AudioPrefs {
  sfxOn: boolean;
  musicOn: boolean;
  setSfx: (on: boolean) => void;
  setMusic: (on: boolean) => void;
}

export const useAudioPrefs = create<AudioPrefs>((set) => ({
  sfxOn: true,
  musicOn: false,
  setSfx: (on) => set({ sfxOn: on }),
  setMusic: (on) => {
    set({ musicOn: on });
    if (on) startAmbient();
    else stopAmbient();
  },
}));

/** The sound state for session_start (a covariate; changes are logged as `sound_toggle`). */
export function soundState(): SoundState {
  const p = useAudioPrefs.getState();
  return { effects: p.sfxOn, ambience: p.musicOn };
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let ambient: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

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

/** Deterministic noise (a tiny LCG): audio needs no randomness, and Math's PRNG is banned. */
function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise) return noise;
  const len = ac.sampleRate * 2;
  noise = ac.createBuffer(1, len, ac.sampleRate);
  const data = noise.getChannelData(0);
  let x = 22222;
  for (let i = 0; i < len; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (x / 0x3fffffff - 1) * 0.6;
  }
  return noise;
}

function burst(ac: AudioContext, opts: { freq: number; q: number; dur: number; gain: number; type?: BiquadFilterType }) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const f = ac.createBiquadFilter();
  f.type = opts.type ?? "bandpass";
  f.frequency.value = opts.freq;
  f.Q.value = opts.q;
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t, (t * 7.3) % 1.5);
  src.stop(t + opts.dur + 0.05);
}

function tone(ac: AudioContext, opts: { freq: number; dur: number; gain: number; type?: OscillatorType }) {
  const o = ac.createOscillator();
  o.type = opts.type ?? "sine";
  o.frequency.value = opts.freq;
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + opts.dur + 0.05);
}

export function sfx(kind: Sfx): void {
  if (!useAudioPrefs.getState().sfxOn) return;
  const ac = context();
  if (!ac) return;
  try {
    if (ac.state === "suspended") void ac.resume();
    switch (kind) {
      case "open": // paper rustle
        burst(ac, { freq: 3200, q: 0.6, dur: 0.18, gain: 0.05 });
        break;
      case "close":
        burst(ac, { freq: 2200, q: 0.8, dur: 0.12, gain: 0.03 });
        break;
      case "place": // wooden click
        tone(ac, { freq: 190, dur: 0.09, gain: 0.12, type: "triangle" });
        burst(ac, { freq: 1200, q: 2, dur: 0.05, gain: 0.06 });
        break;
      case "select":
        tone(ac, { freq: 520, dur: 0.07, gain: 0.04, type: "triangle" });
        break;
      case "toggle":
        tone(ac, { freq: 660, dur: 0.06, gain: 0.03, type: "sine" });
        break;
      case "door":
        tone(ac, { freq: 110, dur: 0.5, gain: 0.06, type: "triangle" });
        burst(ac, { freq: 400, q: 0.7, dur: 0.6, gain: 0.03, type: "lowpass" });
        break;
    }
  } catch {
    /* audio must never break the game */
  }
}

function startAmbient(): void {
  const ac = context();
  if (!ac || ambient) return;
  try {
    if (ac.state === "suspended") void ac.resume();
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac);
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 280;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 1.5);
    src.connect(f).connect(gain).connect(ac.destination);
    src.start();
    ambient = { src, gain };
  } catch {
    ambient = null;
  }
}

function stopAmbient(): void {
  if (!ambient || !ctx) return;
  const { src, gain } = ambient;
  ambient = null;
  try {
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    src.stop(ctx.currentTime + 0.7);
  } catch {
    /* ignore */
  }
}
