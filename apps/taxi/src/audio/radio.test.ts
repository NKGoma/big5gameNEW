import { existsSync } from "node:fs";
import { join } from "node:path";
import { RADIO_STATIONS } from "@little-worlds/schema";
import { afterEach, describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import audioReport from "../../data/audio.json";
import { DINER_DATA, RADIO } from "../data.ts";
import { createSoundLog, soundPrefs } from "../ui/sound.ts";
import { createRadio, programAt } from "./radio.ts";

const files = audioReport.files as Record<string, { seconds: number; lufs: number }>;
const publicAudio = (file: string) => join(import.meta.dirname, "../../public/audio", file);

describe("the radio's tracks", () => {
  it("has three tracks on every station but Off, in the order of the config", () => {
    expect(RADIO.stations.map((s) => s.id)).toEqual([...RADIO_STATIONS]);
    for (const s of RADIO.stations) expect(s.tracks).toHaveLength(s.id === "off" ? 0 : 3);
  });

  it("has every file, as long as the list says and equally loud (within 1 LU)", () => {
    const radio = RADIO.stations.flatMap((s) => s.tracks);
    const songs = DINER_DATA.jukebox.flatMap((j) => [j.conventional, j.complex]);
    for (const t of [...radio, ...songs]) {
      expect(existsSync(publicAudio(t.file)), t.file).toBe(true);
      expect(files[t.id], t.id).toBeDefined();
    }
    for (const t of radio) expect(files[t.id]!.seconds).toBe(t.seconds);
    const loud = Object.values(files).map((f) => f.lufs);
    expect(Math.max(...loud) - Math.min(...loud)).toBeLessThanOrEqual(1);
  });

  it("keeps a station's program running while nobody listens", () => {
    const tracks = [
      { file: "a", seconds: 60 },
      { file: "b", seconds: 40 },
    ];
    expect(programAt(tracks, 10)).toEqual({ file: "a", at: 10, index: 0 });
    expect(programAt(tracks, 75)).toEqual({ file: "b", at: 15, index: 1 });
    expect(programAt(tracks, 130)).toEqual({ file: "a", at: 30, index: 0 });
    expect(programAt([], 5)).toBeNull();
  });
});

describe("tuning", () => {
  it("logs the start station, each change with its source, and the times off the air", () => {
    const { session, events } = startedSession();
    const radio = createRadio({ logger: session.logger, stations: RADIO_STATIONS, start: "jazz" });
    radio.tune("pop", "key"); // not in the cab yet
    radio.start();
    radio.start();
    radio.tune("folk", "key");
    radio.tune("folk", "click");
    radio.tune("off", "click");
    radio.air(false);
    radio.tune("rock", "key"); // in the diner
    radio.air(true);
    const log = events()
      .filter((e) => e.type.startsWith("radio_"))
      .map((e) => [e.type, e.payload]);
    expect(log).toEqual([
      ["radio_start", { station: "jazz" }],
      ["radio_air", { on: true, station: "jazz" }],
      ["radio_change", { from: "jazz", to: "folk", source: "key" }],
      ["radio_change", { from: "folk", to: "off", source: "click" }],
      ["radio_air", { on: false, station: "off" }],
      ["radio_air", { on: true, station: "off" }],
    ]);
  });
});

describe("the sound state", () => {
  afterEach(() => soundPrefs.setState({ muted: false, volume: 0.7 }));

  it("is logged at the start, every ten seconds and on every change", () => {
    const { session, events, time } = startedSession();
    const log = createSoundLog({ logger: session.logger, timers: session.clockTimers, audible: () => true });
    log.start();
    time.advance(25_000);
    soundPrefs.setState({ muted: true });
    log.changed();
    log.stop();
    time.advance(30_000);
    const states = events().filter((e) => e.type === "sound_state");
    expect(states.map((e) => e.payload)).toEqual([
      { muted: false, volume: 0.7, audible: true },
      { muted: false, volume: 0.7, audible: true },
      { muted: false, volume: 0.7, audible: true },
      { muted: true, volume: 0.7, audible: true },
    ]);
  });
});
