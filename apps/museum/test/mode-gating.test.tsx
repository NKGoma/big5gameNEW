import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App.tsx";
import { makeAppData } from "../src/config/AppContext.tsx";
import { makeTestSession, testManifest } from "./fixtures.ts";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** Every local module reachable from `entry` through static imports. */
function importGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:import|export)\s[^"']*?from\s+["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g)) {
      const spec = m[1] ?? m[2];
      if (spec) visit(resolve(dirname(file), spec));
    }
  };
  visit(entry);
  return new Set([...seen].map((f) => relative(src, f)));
}

describe("mode gating (static)", () => {
  it("Mode A never imports museum code", () => {
    const graph = [...importGraph(join(src, "modes", "ModeA.tsx"))];
    expect(graph.filter((f) => f.startsWith("museum/"))).toEqual([]);
  });
  it("Mode C never imports the rating screen", () => {
    const graph = [...importGraph(join(src, "modes", "ModeC.tsx"))];
    expect(graph.filter((f) => f.startsWith("rating/"))).toEqual([]);
  });
  it("Modes A and B use the same rating component, which reads only config.ratingScale", () => {
    const a = importGraph(join(src, "modes", "ModeA.tsx"));
    const b = importGraph(join(src, "modes", "ModeB.tsx"));
    expect(a.has("rating/RatingSequence.tsx")).toBe(true);
    expect(b.has("rating/RatingSequence.tsx")).toBe(true);
    for (const f of ["modes/ModeA.tsx", "modes/ModeB.tsx", "rating/RatingSequence.tsx"]) {
      expect(readFileSync(join(src, f), "utf8")).not.toMatch(/anchors\s*:|question\s*:|points\s*:/);
    }
  });
});

function renderMode(mode: "A" | "B" | "C") {
  const t = makeTestSession(mode);
  t.session.start();
  const data = makeAppData({ config: t.session.config, manifest: testManifest(), session: t.session, debug: false });
  render(<App data={data} initialStep="consent" />);
  fireEvent.click(screen.getByRole("button", { name: "I agree, start" }));
  return t;
}

describe("mode gating (rendered)", () => {
  it("Mode A goes from intro to the rating screen, never the museum", () => {
    renderMode("A");
    fireEvent.click(screen.getByRole("button", { name: "Begin" }));
    expect(screen.getByTestId("rating-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("museum-room")).toBeNull();
    expect(screen.queryByTestId("archive")).toBeNull();
  });

  it("Mode C goes from intro to the museum, never the rating screen", () => {
    renderMode("C");
    fireEvent.click(screen.getByRole("button", { name: "Step inside" }));
    expect(screen.getByTestId("museum-room")).toBeInTheDocument();
    expect(screen.queryByTestId("rating-screen")).toBeNull();
    expect(document.querySelector(".rating-scale")).toBeNull();
  });

  it("Mode B starts with the rating screen styled as the archive", () => {
    renderMode("B");
    fireEvent.click(screen.getByRole("button", { name: "Step inside" }));
    expect(screen.getByTestId("rating-screen")).toHaveClass("rating--archive");
    expect(screen.queryByTestId("museum-room")).toBeNull();
  });

  it("Modes A and B render the identical scale: same points, order, labels and question", () => {
    const scaleOf = (mode: "A" | "B") => {
      renderMode(mode);
      fireEvent.click(screen.getByRole("button", { name: mode === "A" ? "Begin" : "Step inside" }));
      const group = screen.getByRole("radiogroup");
      const out = {
        question: group.getAttribute("aria-label"),
        points: [...group.querySelectorAll("[role=radio]")].map((b) => b.getAttribute("aria-label")),
        anchors: [...group.querySelectorAll(".rating-anchor")].map((a) => a.textContent),
      };
      document.body.innerHTML = "";
      return out;
    };
    const a = scaleOf("A");
    const b = scaleOf("B");
    expect(b).toEqual(a);
    expect(a.points).toEqual(["1, Dislike very much", "2", "3", "4, Neither like nor dislike", "5", "6", "7, Like very much"]);
  });
});
