import { mulberry32 } from "@little-worlds/measurement";
import { SHORE } from "../city/coast.ts";
import { RADIO } from "../data.ts";
import { CAR, forwardSpeed } from "../sim/car.ts";
import type { World } from "../sim/world.ts";
import { soundPrefs } from "../ui/sound.ts";
import { programAt, type Radio } from "./radio.ts";

/**
 * Everything the player hears. Music comes from files (the radio and the jukebox, one mastering
 * chain, same loudness); the cab, the sound check and the seaside are synthesized here. Every feedback
 * sound is the same whatever was chosen. Nothing is logged here.
 */
const LEVEL = { music: 0.62, engine: 0.055, tires: 0.1, wind: 0.05, sea: 0.09, sfx: 0.3, voice: 0.95, crowd: 0.32 } as const;

export type Work = "tidy" | "refuel" | "flat";
export interface GameAudio {
  /** From a click: browsers start sound only after one. */
  unlock(): void;
  /** What the browser says about the output: running and turned up. */
  audible(): boolean | null;
  attachRadio(radio: Radio): void;
  /** The song in the diner, until `jukebox(null)`. */
  jukebox(file: string | null): void;
  /** Every animation frame: the cab and the seaside follow the world. */
  drive(world: World, driving: boolean, dt: number): void;
  /** A spoken line, `at` seconds after its start: dispatch, or a driver on the channel. null: quiet. */
  voice(id: string | null, at?: number): void;
  /** Many people talking nearby: the diner's counter, three passengers (0: nobody). */
  crowd(level: number): void;
  /** The drivers' channel is on: the music steps back a little. */
  channel(on: boolean): void;
  door(): void;
  chime(): void;
  bump(speed: number): void;
  tick(): void;
  honk(): void;
  /** Something done beside the cab, or the flat tire: the same sound every time. */
  work(kind: Work): void;
  /** At the harbor the sea is close, wherever the cab stands. */
  shore(on: boolean): void;
  /** A pause: nothing is heard until it is over. */
  hush(on: boolean): void;
  open(): void;
  stop(): void;
}

export function createAudio(base: string): GameAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let radio: Radio | null = null;
  const url = (file: string) => `${base}audio/${file}`;
  const rnd = mulberry32(0xa0d10);

  // ---- music: two decks so that songs fade into each other -------------------------------------
  class Deck {
    readonly el = new Audio();
    gain: GainNode | null = null;
    constructor(onEnd: () => void) {
      this.el.preload = "auto";
      this.el.addEventListener("ended", onEnd);
    }
    connect(c: AudioContext, to: AudioNode) {
      if (this.gain) return;
      this.gain = c.createGain();
      this.gain.gain.value = 0;
      c.createMediaElementSource(this.el).connect(this.gain).connect(to);
    }
    play(file: string, at: number, fade: number, level: number = LEVEL.music) {
      const src = url(file);
      if (!this.el.src.endsWith(src)) this.el.src = src;
      try {
        this.el.currentTime = at;
      } catch {
        // not loaded yet: starts at the beginning
      }
      void this.el.play().catch(() => {});
      if (ctx && this.gain) this.gain.gain.setTargetAtTime(level, ctx.currentTime, fade);
    }
    fadeOut(fade: number) {
      if (ctx && this.gain) this.gain.gain.setTargetAtTime(0, ctx.currentTime, fade);
      setTimeout(() => {
        if (!this.gain || this.gain.gain.value < 0.02) this.el.pause();
      }, fade * 5000);
    }
  }
  let radioDeck: Deck | null = null;
  let jukeDeck: Deck | null = null;
  let voiceDeck: Deck | null = null;
  let crowdDeck: Deck | null = null;
  let music: GainNode | null = null; // the radio's own level: it steps back for voices
  let listening = false;
  let speaking = false;
  let crowded = 0;
  let hushed: Deck[] | null = null; // in a pause: what was playing
  let atSea = false;
  const duck = () => {
    if (ctx && music) music.gain.setTargetAtTime(speaking ? 0.42 : listening ? 0.72 : 1, ctx.currentTime, 0.18);
  };
  let startedAt = 0; // context time when the stations went on the air
  const shifts = new Map<string, number>(); // per station: seconds its program runs ahead
  const tracksOf = (id: string) => RADIO.stations.find((s) => s.id === id)?.tracks ?? [];

  function syncRadio(blip: boolean) {
    if (!ctx || !radio || !radioDeck) return;
    const { station, onAir } = radio.store.getState();
    const tracks = tracksOf(station);
    const p = onAir && tracks.length > 0 ? programAt(tracks, ctx.currentTime - startedAt + (shifts.get(station) ?? 0)) : null;
    if (blip) tuning();
    if (!p) return radioDeck.fadeOut(0.08);
    if (radioDeck.gain) {
      radioDeck.gain.gain.cancelScheduledValues(ctx.currentTime);
      radioDeck.gain.gain.setValueAtTime(0, ctx.currentTime);
    }
    radioDeck.play(p.file, p.at, 0.12);
  }
  function nextTrack() {
    if (!ctx || !radio) return;
    const { station } = radio.store.getState();
    const tracks = tracksOf(station);
    if (tracks.length === 0) return;
    // move this station's clock to the start of its next track
    const now = ctx.currentTime - startedAt + (shifts.get(station) ?? 0);
    const p = programAt(tracks, now)!;
    const file = radioDeck?.el.src.split("/").pop();
    const i = Math.max(
      0,
      tracks.findIndex((t) => t.file === file),
    );
    const next = (i + 1) % tracks.length;
    if (p.index !== next || p.at > 1) {
      const total = tracks.reduce((n, t) => n + t.seconds, 0);
      const start = tracks.slice(0, next).reduce((n, t) => n + t.seconds, 0);
      shifts.set(station, (shifts.get(station) ?? 0) + ((start - (now % total) + total) % total));
    }
    syncRadio(false);
  }

  // ---- the cab and the seaside ---------------------------------------------------------------------
  let noise: AudioBuffer | null = null;
  let cab: {
    osc: OscillatorNode[];
    low: BiquadFilterNode;
    engine: GainNode;
    tires: GainNode;
    squeal: BiquadFilterNode;
    wind: GainNode;
    sea: GainNode;
  } | null = null;
  let gullIn = 3;

  function noiseSource(c: AudioContext): AudioBufferSourceNode {
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    }
    const s = c.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    return s;
  }
  function filter(c: AudioContext, type: BiquadFilterType, f: number, q = 0.7) {
    const b = c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  function silent(c: AudioContext, to: AudioNode) {
    const g = c.createGain();
    g.gain.value = 0;
    g.connect(to);
    return g;
  }

  function build() {
    const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (ctx || !AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    const c = ctx;
    master = c.createGain();
    const soft = c.createDynamicsCompressor();
    soft.threshold.value = -12;
    soft.ratio.value = 4;
    master.connect(soft).connect(c.destination);
    const follow = () => {
      const { muted, volume } = soundPrefs.getState();
      master!.gain.setTargetAtTime(muted ? 0 : volume * volume * 1.6, c.currentTime, 0.05);
    };
    follow();
    soundPrefs.subscribe(follow);
    radioDeck = new Deck(nextTrack);
    jukeDeck = new Deck(() => {
      void jukeDeck!.el.play().catch(() => {}); // a long choice: the song starts over
    });
    voiceDeck = new Deck(() => {
      speaking = false;
      duck();
    });
    crowdDeck = new Deck(() => {});
    crowdDeck.el.loop = true;
    music = c.createGain();
    music.connect(master);
    voiceDeck.connect(c, master);
    crowdDeck.connect(c, master);
    radioDeck.connect(c, music);
    jukeDeck.connect(c, master);

    // engine: two detuned saws and a low hum behind a filter that opens with the throttle
    const engine = silent(c, master);
    const low = filter(c, "lowpass", 260, 1.2);
    low.connect(engine);
    const osc = [
      ["sawtooth", 1, 0.5],
      ["sawtooth", 1.012, 0.4],
      ["square", 0.5, 0.35],
      ["triangle", 2, 0.25],
    ].map(([type, ratio, level]) => {
      const o = c.createOscillator();
      o.type = type as OscillatorType;
      o.frequency.value = 40 * (ratio as number);
      const g = c.createGain();
      g.gain.value = level as number;
      o.connect(g).connect(low);
      o.start();
      return o;
    });
    const tires = silent(c, master);
    const squeal = filter(c, "bandpass", 1150, 6);
    const n1 = noiseSource(c);
    n1.connect(squeal).connect(tires);
    n1.connect(filter(c, "bandpass", 2300, 9)).connect(tires);
    n1.start();
    const wind = silent(c, master);
    const n2 = noiseSource(c);
    n2.playbackRate.value = 0.7;
    n2.connect(filter(c, "lowpass", 620)).connect(wind);
    n2.start();
    const sea = silent(c, master);
    const n3 = noiseSource(c);
    n3.playbackRate.value = 0.45;
    const swell = c.createGain();
    swell.gain.value = 0.6;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.14;
    const depth = c.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    n3.connect(filter(c, "lowpass", 900))
      .connect(swell)
      .connect(sea);
    n3.start();
    cab = { osc, low, engine, tires, squeal, wind, sea };
  }

  // ---- small sounds ----------------------------------------------------------------------------------
  function tone(f: number, at: number, len: number, level: number, type: OscillatorType = "sine", to = f) {
    if (!ctx || !master) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level * LEVEL.sfx, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0004, t + len);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  function hiss(f: number, at: number, len: number, level: number, type: BiquadFilterType = "bandpass", q = 1) {
    if (!ctx || !master) return;
    const t = ctx.currentTime + at;
    const s = noiseSource(ctx);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level * LEVEL.sfx, t);
    g.gain.exponentialRampToValueAtTime(0.0004, t + len);
    s.connect(filter(ctx, type, f, q))
      .connect(g)
      .connect(master);
    s.start(t, rnd() * 2);
    s.stop(t + len + 0.05);
  }
  /** Between two stations: the same short crackle every time. */
  function tuning() {
    hiss(1800, 0, 0.16, 0.5, "bandpass", 2);
    tone(900, 0, 0.12, 0.12, "sine", 1700);
  }
  function gullCry(level: number) {
    for (let i = 0; i < 3; i++) tone(1150 - i * 60, i * 0.24, 0.2, 0.16 * level, "triangle", 1500 - i * 90);
  }

  return {
    unlock() {
      build();
      void ctx?.resume?.();
    },
    audible() {
      if (!ctx) return null;
      const { muted, volume } = soundPrefs.getState();
      // in a pause the output rests, but the setting is what it was
      return (ctx.state === "running" || hushed !== null) && !muted && volume > 0;
    },
    attachRadio(r) {
      radio = r;
      let last = r.store.getState();
      r.store.subscribe((s) => {
        const first = startedAt === 0;
        if (first && ctx) startedAt = ctx.currentTime;
        const changed = s.station !== last.station;
        last = s;
        syncRadio(changed);
      });
    },
    jukebox(file) {
      if (!jukeDeck) return;
      if (file) jukeDeck.play(file, 0, 0.25);
      else jukeDeck.fadeOut(0.25);
    },
    voice(id, at = 0) {
      if (!voiceDeck) return;
      speaking = id !== null;
      if (id && at === 0) hiss(2900, 0, 0.07, 0.22, "bandpass", 3); // the set clicks before every line
      if (id) voiceDeck.play(`voice/${id}.mp3`, at, 0.02, LEVEL.voice);
      else voiceDeck.fadeOut(0.05);
      duck();
    },
    crowd(level) {
      if (!crowdDeck || level === crowded) return;
      crowded = level;
      if (level > 0) crowdDeck.play("voice/crowd.mp3", crowdDeck.el.currentTime, 0.5, LEVEL.crowd * level);
      else crowdDeck.fadeOut(0.4);
    },
    channel(on) {
      listening = on;
      duck();
    },
    drive(w, driving, dt) {
      if (!ctx || !cab) return;
      const t = ctx.currentTime;
      const c = w.car;
      const v = Math.abs(forwardSpeed(c));
      // four gears: the note climbs and drops back
      const top = CAR.topSpeed + CAR.boostSpeed;
      const gears = [0, 0.2, 0.42, 0.68, 1.01];
      const share = Math.min(1, v / top);
      const g = Math.max(
        1,
        gears.findIndex((x) => x > share),
      );
      const rpm = 0.32 + 0.68 * ((share - gears[g - 1]! * 0.72) / (gears[g]! - gears[g - 1]! * 0.72));
      const f = 34 + 62 * rpm + 8 * g + c.boost * 6;
      cab.osc.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 1.012, 0.5, 2][i]!, t, 0.06));
      cab.low.frequency.setTargetAtTime(170 + 420 * c.throttle + 380 * rpm * share, t, 0.08);
      cab.engine.gain.setTargetAtTime(driving ? LEVEL.engine * (0.55 + 0.6 * c.throttle + 0.35 * share) : 0, t, 0.12);
      const slip = Math.max(0, Math.min(1, (Math.abs(c.slide) - 70) / 170)) * Math.min(1, v / 120 + 0.4);
      cab.tires.gain.setTargetAtTime(driving ? LEVEL.tires * slip : 0, t, 0.04);
      cab.squeal.frequency.setTargetAtTime(980 + 420 * slip, t, 0.05);
      cab.wind.gain.setTargetAtTime(driving ? LEVEL.wind * (share * share + c.boost * 0.7) : 0, t, 0.2);
      // the sea is louder at the shore; gulls call there now and then
      let near = Infinity;
      for (let i = 0; i < SHORE.length; i += 6) near = Math.min(near, Math.hypot(SHORE[i]!.x - c.x, SHORE[i]!.y - c.y));
      const coast = atSea ? 0.85 : Math.max(0, 1 - near / 1100);
      cab.sea.gain.setTargetAtTime(LEVEL.sea * (0.08 + coast), t, 0.5);
      gullIn -= dt;
      if (gullIn < 0) {
        gullIn = 5 + rnd() * 9;
        if (coast > 0.15) gullCry(coast);
      }
    },
    door() {
      hiss(240, 0, 0.12, 1.1, "lowpass");
      tone(96, 0, 0.14, 0.9, "sine", 60);
      hiss(900, 0.03, 0.05, 0.25);
    },
    chime() {
      // the sound check before the shift, and nothing else: money makes no sound
      for (const [i, n] of [1046.5, 1318.5, 1568, 2093].entries()) {
        tone(n, i * 0.085, 0.7, 0.42);
        tone(n * 2.01, i * 0.085, 0.35, 0.12);
      }
      hiss(5200, 0.34, 0.18, 0.16);
    },
    bump(speed) {
      const k = Math.min(1, speed / 260);
      tone(110, 0, 0.18, 0.5 + 0.5 * k, "sine", 52);
      hiss(420, 0, 0.1, 0.35 * k + 0.1, "lowpass");
    },
    tick() {
      tone(660, 0, 0.07, 0.3, "triangle", 880);
    },
    work(kind) {
      if (kind === "tidy") for (let i = 0; i < 6; i++) hiss(2400 + (i % 2) * 700, i * 0.72 + 0.15, 0.34, 0.3, "bandpass", 1.2);
      else if (kind === "refuel") {
        tone(210, 0.1, 0.09, 0.4, "square");
        for (let i = 0; i < 18; i++) tone(150 + (i % 3) * 14 + i * 5, 0.4 + i * 0.24, 0.13, 0.3, "sine", 205 + i * 7);
        tone(320, 4.75, 0.08, 0.4, "square");
      } else {
        hiss(1500, 0, 0.9, 0.4, "highpass");
        for (let i = 0; i < 5; i++) tone(84, 0.12 + i * 0.13, 0.1, 0.55 - i * 0.08, "sine", 58);
      }
    },
    shore(on) {
      atSea = on;
    },
    hush(on) {
      if (!ctx || on === (hushed !== null)) return;
      if (on) {
        // the files stop too, or they would run on unheard
        hushed = [radioDeck, jukeDeck, voiceDeck, crowdDeck].filter((d): d is Deck => d !== null && !d.el.paused);
        for (const d of hushed) d.el.pause();
        void ctx.suspend();
      } else {
        for (const d of hushed!) void d.el.play().catch(() => {});
        hushed = null;
        void ctx.resume();
      }
    },
    honk() {
      for (const at of [0, 0.2]) {
        tone(392, at, 0.15, 0.4, "square");
        tone(494, at, 0.15, 0.3, "square");
      }
    },
    open() {
      tone(520, 0, 0.09, 0.4, "triangle");
      tone(780, 0.09, 0.22, 0.4, "triangle");
      hiss(2600, 0.02, 0.05, 0.4);
    },
    stop() {
      radioDeck?.fadeOut(0.5);
      jukeDeck?.fadeOut(0.5);
      voiceDeck?.fadeOut(0.2);
      crowdDeck?.fadeOut(0.5);
      crowded = 0;
      if (ctx && cab) for (const g of [cab.engine, cab.tires, cab.wind, cab.sea]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    },
  };
}
