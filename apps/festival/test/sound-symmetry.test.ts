/**
 * Sound is the same for everyone (PRD §11; guardrails D1 2 and D2 4): one piece of music all day,
 * and only two plain cues, each played from one place that does not know who is around or who a
 * crate is for. This scans the source for every cue and every use of the audio module.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(import.meta.dirname, "..", "src");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe("sound symmetry", () => {
  const all = files(src).map((p) => ({ path: relative(src, p).replaceAll("\\", "/"), text: readFileSync(p, "utf8") }));

  it("cues are played only for an activity step (any spot), for mooring (any dock) and for a new lantern piece (any source)", () => {
    const calls = all.flatMap((f) => [...f.text.matchAll(/\bcue\(("[a-z]+")\)/g)].map((m) => `${f.path} ${m[1]}`));
    expect(calls.sort()).toEqual([
      'activities/AttractionScene.tsx "tap"',
      'activities/AttractionScene.tsx "tap"',
      'lantern/LanternHud.tsx "piece"',
      'map/MapView.tsx "arrive"',
    ]);
  });

  it("only the flow starts and stops the music; nothing else touches audio", () => {
    const users = all.filter((f) => /from "\.\.\/ui\/audio\.ts"|from "\.\/audio\.ts"/.test(f.text)).map((f) => f.path);
    expect(users.sort()).toEqual([
      "activities/AttractionScene.tsx",
      "flow/FestivalFlow.tsx",
      "lantern/LanternHud.tsx",
      "map/MapView.tsx",
      "measurement/session.ts",
      "ui/SoundToggle.tsx",
    ]);
    // the session only reads the sound state for session_start (a covariate)
    const session = all.find((f) => f.path === "measurement/session.ts")!;
    expect(session.text).toMatch(/import \{ soundState \} from "\.\.\/ui\/audio\.ts";/);
    for (const f of all) if (f.path !== "ui/audio.ts") expect(f.text, f.path).not.toMatch(/AudioContext|new Audio\(/);
  });

  it("the piece chime depends only on the number of pieces (no source, spot or company in the HUD)", () => {
    const hud = all
      .find((f) => f.path === "lantern/LanternHud.tsx")!
      .text.replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, ""); // code only, not comments
    expect(hud).not.toMatch(/source|configuration|companion|isQuiet|quiet/i);
  });

  it("the step buttons play the tap whatever the configuration (no branch on the spot)", () => {
    const scene = all.find((f) => f.path === "activities/AttractionScene.tsx")!.text;
    for (const m of scene.matchAll(/cue\("tap"\);\s*\n\s*(st\.\w+)/g)) expect(["st.tap", "st.choose"]).toContain(m[1]);
  });
});
