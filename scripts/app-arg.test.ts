import { describe, expect, it } from "vitest";
import { appArg, withoutAppArg } from "./app-arg.ts";

describe("--app", () => {
  it("defaults to the museum, or to every app when asked", () => {
    expect(appArg([])).toEqual(["museum"]);
    expect(appArg([], { fallback: "all" })).toEqual(["museum", "workshop", "festival", "kite", "taxi"]);
    expect(appArg(["--app", "all"])).toEqual(["museum", "workshop", "festival", "kite", "taxi"]);
    expect(appArg(["--app", "festival"])).toEqual(["festival"]);
  });

  it("reads --app name and --app=name, and rejects apps the script does not support", () => {
    expect(appArg(["--app", "workshop"])).toEqual(["workshop"]);
    expect(appArg(["-x", "--app=museum"])).toEqual(["museum"]);
    expect(() => appArg(["--app", "lighthouse"])).toThrow(/--app must be one of/);
    expect(() => appArg(["--app", "workshop"], { allowed: ["museum"] })).toThrow(/museum/);
  });

  it("strips --app before passing arguments on", () => {
    expect(withoutAppArg(["--app", "museum", "-g", "x", "--app=all", "--project=desktop"])).toEqual([
      "-g",
      "x",
      "--project=desktop",
    ]);
  });
});
