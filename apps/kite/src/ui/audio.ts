import type { SoundState } from "@little-worlds/schema";
import { mulberry32 } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";

/**
 * Wind Traveller sound, synthesized with the Web Audio API (no files to license). One soft wind
 * bed that rises and falls slowly, the same for everyone all the time, and a very quiet pad of two
 * notes. When the wind pauses (an interruption) the wind fades down over two seconds and back up
 * afterwards: never a sudden or loud sound (PRD §12.3). No cue marks a weather event, a check of
 * the weather card or anything else the player does, except a photo: a soft shutter click, the
 * same for every photo in every window (photo journey spec §3).
 *
 * Sound is not a measured behavior. Its state is a covariate (mood): logged in session_start and,
 * when the player changes it, as `sound_toggle` (from the toggle's click handler).
 */
export const soundPrefs = createStore<{ on: boolean; setOn: (on: boolean) => void }>()((set) => ({
  on: true,
  setOn: (on) => {
    set({ on });
    if (master && ctx) master.gain.setTargetAtTime(on ? MASTER_GAIN : 0, ctx.currentTime, 0.2);
  },
}));

/** The sound state for session_start. */
export function soundState(): SoundState {
  return { all: soundPrefs.getState().on };
}

const MASTER_GAIN = 0.5;
const WIND_GAIN = 0.16;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let wind: GainNode | null = null;
let nodes: AudioScheduledSourceNode[] = [];

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = soundPrefs.getState().on ? MASTER_GAIN : 0;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
    master = null;
  }
  return ctx;
}

/** Starts the wind (call from a click: browsers start audio only after a gesture). Idempotent. */
export function startAmbient() {
  const ac = context();
  if (!ac || !master || wind) return;
  void ac.resume?.();
  // 4 s of deterministic noise, looped (a fixed seed: the same wind for everyone)
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  const rnd = mulberry32(0x5eed);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = 0.985 * last + 0.015 * (rnd() * 2 - 1); // brown-ish noise: soft, no hiss
    data[i] = last * 6;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 520;
  wind = ac.createGain();
  wind.gain.value = 0;
  wind.gain.setTargetAtTime(WIND_GAIN, ac.currentTime, 2);
  // a slow swell: ±35% every 11 s
  const lfo = ac.createOscillator();
  lfo.frequency.value = 1 / 11;
  const depth = ac.createGain();
  depth.gain.value = WIND_GAIN * 0.35;
  lfo.connect(depth).connect(wind.gain);
  src.connect(filter).connect(wind).connect(master);
  // the pad: two quiet sine notes (D3, A3)
  const pad = ac.createGain();
  pad.gain.value = 0;
  pad.gain.setTargetAtTime(0.025, ac.currentTime, 3);
  pad.connect(master);
  for (const f of [146.83, 220]) {
    const o = ac.createOscillator();
    o.type = "sine";
    o.frequency.value = f;
    o.connect(pad);
    o.start();
    nodes.push(o);
  }
  src.start();
  lfo.start();
  nodes.push(src, lfo);
}

/** The wind pauses (an interruption) or comes back: a slow fade, never a jump. */
export function windResting(resting: boolean) {
  if (!ctx || !wind) return;
  wind.gain.cancelScheduledValues(ctx.currentTime);
  wind.gain.setTargetAtTime(resting ? WIND_GAIN * 0.25 : WIND_GAIN, ctx.currentTime, 0.7);
}

/** A photo was taken: a soft, short shutter click (two quiet filtered-noise ticks), identical every time. */
export function shutter() {
  if (!ctx || !master) return;
  const ac = ctx;
  const len = Math.round(ac.sampleRate * 0.09);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  const rnd = mulberry32(0x5a4b);
  const tick = (start: number, ms: number) => {
    const a = Math.round((start / 1000) * ac.sampleRate);
    const n = Math.round((ms / 1000) * ac.sampleRate);
    for (let i = 0; i < n && a + i < len; i++) data[a + i] = (rnd() * 2 - 1) * Math.exp(-i / (n / 4));
  };
  tick(0, 18);
  tick(55, 22);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2_200;
  const gain = ac.createGain();
  gain.gain.value = 0.12;
  src.connect(filter).connect(gain).connect(master);
  src.start();
}

/** Fades everything out (the end). */
export function stopAmbient() {
  if (!ctx || !master) return;
  const ac = ctx;
  master.gain.setTargetAtTime(0, ac.currentTime, 0.5);
  const old = nodes;
  nodes = [];
  wind = null;
  setTimeout(() => {
    for (const n of old) n.stop();
    if (master) master.gain.value = soundPrefs.getState().on ? MASTER_GAIN : 0;
  }, 2500);
}
