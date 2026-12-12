import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KITE_EVENT_TYPES, PayloadSchemas, SHARED_EVENT_TYPES } from "@little-worlds/schema";

const readme = readFileSync(new URL("../packages/schema/README.md", import.meta.url), "utf8");
const section = (title: string) => {
  const i = readme.indexOf(`## ${title}`);
  const j = readme.indexOf("\n## ", i + 1);
  return readme.slice(i, j === -1 ? undefined : j);
};

describe("schema README", () => {
  it("documents every kite event type", () => {
    const kite = section("Wind Traveller");
    for (const type of KITE_EVENT_TYPES) expect(kite, type).toContain(`\`${type}\``);
  });

  it("documents every shared event type", () => {
    const shared = section("Shared events");
    for (const type of SHARED_EVENT_TYPES) expect(shared, type).toContain(`\`${type}\``);
  });

  it("names only event types that exist", () => {
    const kite = section("Wind Traveller");
    const named = [...kite.matchAll(/^\| `([a-z_]+)`/gm)].map((m) => m[1]!);
    for (const type of named) expect(Object.keys(PayloadSchemas), type).toContain(type);
  });
});
