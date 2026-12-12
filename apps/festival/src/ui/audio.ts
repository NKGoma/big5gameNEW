import type { SoundState } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";

/**
 * Festival sound, synthesized with the Web Audio API (no audio files to license). One soft piece
 * of music plays the same everywhere and all session (PRD §11): it never changes with the place, the
 * company or the choices. Three plain cues, the same wherever they happen: a water "plop" when the
 * boat moors at any dock, a soft tap for every step of every activity at every spot, and a chime
 * when the lantern gets a new piece (from any source; Lantern Night spec §2.1). Nothing else makes
 * a sound: no sound marks a social moment, a choice or a delivery (self or other).
 * Sound is not a measured behavior. Its state is a covariate (mood): logged in session_start and,
 * when the player changes it, as `sound_toggle` (from the toggle's click handler).
 */
export type Cue = "arrive" | "tap" | "piece";

export const soundPrefs = createStore<{ on: boolean; setOn: (on: boolean) => void }>()((set) => ({
  on: true,
  setOn: (on) => {
    set({ on });
    if (master && ctx) master.gain.setTargetAtTime(on ? MASTER_GAIN : 0, ctx.currentTime, 0.1);
  },
}));

/** The sound state for session_start. */
export function soundState(): SoundState {
  return { all: soundPrefs.getState().on };
}

const MASTER_GAIN = 0.6;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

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

interface Tone {
  at: number;
  freq: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  attack?: number;
}
function tone(ac: AudioContext, o: Tone) {
  const osc = ac.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, o.at);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, o.at);
  g.gain.exponentialRampToValueAtTime(o.gain, o.at + (o.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.dur);
  osc.connect(g).connect(master!);
  osc.start(o.at);
  osc.stop(o.at + o.dur + 0.05);
}

/** A plain cue. Silent when sound is off or before the first gesture has started the audio. */
export function cue(kind: Cue) {
  const ac = ctx;
  if (!ac || !master || !soundPrefs.getState().on) return;
  const t = ac.currentTime + 0.01;
  if (kind === "arrive") {
    // a soft drop into the water
    const osc = ac.createOscillator();
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.18);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.3);
  } else if (kind === "piece") {
    // a small two-note chime (D5, A5), the same for every piece
    tone(ac, { at: t, freq: 587.33, dur: 0.5, gain: 0.05, attack: 0.01 });
    tone(ac, { at: t + 0.12, freq: 880, dur: 0.7, gain: 0.045, attack: 0.01 });
  } else {
    tone(ac, { at: t, freq: 660, dur: 0.12, gain: 0.04, type: "triangle", attack: 0.004 });
  }
}

// ---------- the music: a slow pentatonic loop over a soft drone, the same for everyone ----------

const STEP_S = 0.6;
/** D major pentatonic, from D4. */
const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25];
/** 32 steps; a number is a scale degree, null a rest. Fixed: no randomness in the music. */
// prettier-ignore
const MELODY: (number | null)[] = [
  0, null, 2, null, 3, null, null, 4, 3, null, 2, null, null, null, 1, null,
  2, null, 3, null, 5, null, null, 4, 3, null, 2, null, 1, null, null, null,
];
/** Bass notes every 8 steps (D3, B2, G2, A2). */
const BASS = [146.83, 123.47, 98.0, 110.0];

let loop: ReturnType<typeof setInterval> | null = null;
let nextStep = 0;
let nextTime = 0;

function schedule() {
  const ac = ctx;
  if (!ac) return;
  while (nextTime < ac.currentTime + 0.8) {
    const k = nextStep % MELODY.length;
    const deg = MELODY[k];
    if (deg !== null && deg !== undefined) tone(ac, { at: nextTime, freq: SCALE[deg]!, dur: 1.4, gain: 0.035, attack: 0.03 });
    if (k % 8 === 0) {
      const f = BASS[(k / 8) % BASS.length]!;
      tone(ac, { at: nextTime, freq: f, dur: STEP_S * 8, gain: 0.03, attack: 0.6 });
      tone(ac, { at: nextTime, freq: f * 1.5, dur: STEP_S * 8, gain: 0.015, attack: 0.8 });
    }
    nextStep++;
    nextTime += STEP_S;
  }
}

/** Starts the music (call from a click: browsers start audio only after a gesture). Idempotent. */
export function startMusic() {
  const ac = context();
  if (!ac || loop !== null) return;
  void ac.resume?.();
  nextStep = 0;
  nextTime = ac.currentTime + 0.1;
  schedule();
  loop = setInterval(schedule, 250);
}

/** Fades the music out (the end of the session). */
export function stopMusic() {
  if (loop !== null) clearInterval(loop);
  loop = null;
}
