import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DeliveryMenusFileSchema } from "@little-worlds/schema";
import { deliveryMenusFile, svoFile } from "./festival-data.ts";

const DATA = join(import.meta.dirname, "..", "apps", "festival", "data");

describe("festival data files", () => {
  it("svo-primary.json is what scripts/festival-data.ts generates", () => {
    expect(JSON.parse(readFileSync(join(DATA, "svo-primary.json"), "utf8"))).toEqual(svoFile());
  });

  it("delivery-menus.json is what scripts/festival-data.ts generates, and balanced", () => {
    const stored = JSON.parse(readFileSync(join(DATA, "delivery-menus.json"), "utf8"));
    expect(stored).toEqual(deliveryMenusFile());
    const file = DeliveryMenusFileSchema.parse(stored);
    expect(file.menus).toHaveLength(18);
    for (let b = 0; b < 3; b++) {
      const types = file.menus
        .slice(b * 6, b * 6 + 6)
        .flatMap((m) => m.crates.map((c) => `${c.beneficiary}:${c.distance}:${c.tokens}`));
      expect(new Set(types).size).toBe(18);
    }
  });
});
