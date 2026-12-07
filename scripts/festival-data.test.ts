import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { svoFile } from "./festival-data.ts";

const DATA = join(import.meta.dirname, "..", "apps", "festival", "data");

describe("festival data files", () => {
  it("svo-primary.json is what scripts/festival-data.ts generates", () => {
    expect(JSON.parse(readFileSync(join(DATA, "svo-primary.json"), "utf8"))).toEqual(svoFile());
  });
});
