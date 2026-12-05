import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import baseConfig from "../apps/museum/public/research.config.json" with { type: "json" };
import baseConsent from "../apps/museum/public/consent.json" with { type: "json" };
import { checkDeploy, checkDeployDir } from "./check-deploy.ts";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "museum", "public");

const ready = {
  config: {
    ...baseConfig,
    studyId: "pilot1",
    consentVersion: "ethics-2027-01",
    logEndpoint: "https://log.example.org/events",
    allowedOrigins: ["https://game.example.org"],
    completionRedirectUrl: "https://platform.example/done?pid={pid}",
  },
  consent: { ...baseConsent, version: "ethics-2027-01", placeholder: false },
  manifestProblems: [],
  manifestWarnings: [],
  env: {},
};

describe("check-deploy", () => {
  it("the repository as shipped is not ready for participants, for the right reasons", async () => {
    const { errors } = await checkDeployDir(publicDir, {});
    const text = errors.join("\n");
    expect(text).toMatch(/studyId is "dev"/);
    expect(text).toMatch(/consentVersion/);
    expect(text).toMatch(/logEndpoint is empty/);
    expect(text).toMatch(/allowedOrigins is empty/);
    expect(text).toMatch(/consent.json is still the placeholder/);
    expect(text).toMatch(/placeholder artworks/);
  });

  it("a complete production setup passes; TO VERIFY settings left at their defaults are listed as warnings", () => {
    const { errors, warnings } = checkDeploy(ready);
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.slice(0, 15))).toEqual(["open question 1", "open question 4"]);
    const confirmed = checkDeploy({
      ...ready,
      config: { ...ready.config, idleThresholdMs: 20000, ratingScale: { ...ready.config.ratingScale, question: "Q?" } },
    });
    expect(confirmed).toEqual({ errors: [], warnings: [] });
    const phones = checkDeploy({
      ...ready,
      config: {
        ...ready.config,
        idleThresholdMs: 20000,
        allowedDevices: ["desktop", "mobile"],
        ratingScale: { ...ready.config.ratingScale, question: "Q?" },
      },
    });
    expect(phones.errors).toEqual([]);
    expect(phones.warnings).toEqual([expect.stringMatching(/^allowedDevices includes mobile/)]);
  });

  it("refuses http endpoints, non-origin entries, debug builds and a consent version mismatch", () => {
    const { errors } = checkDeploy({
      ...ready,
      config: { ...ready.config, logEndpoint: "http://log.example.org/events", allowedOrigins: ["https://game.example.org/"] },
      consent: { ...ready.consent, version: "other" },
      env: { VITE_ALLOW_DEBUG: "true" },
    });
    expect(errors.join("\n")).toMatch(/https/);
    expect(errors.join("\n")).toMatch(/bare origin/);
    expect(errors.join("\n")).toMatch(/VITE_ALLOW_DEBUG/);
    expect(errors.join("\n")).toMatch(/differs from consentVersion/);
  });

  it("warns when the consent text frames the game as a personality test (guardrail 8)", () => {
    const { warnings } = checkDeploy({
      ...ready,
      consent: { ...ready.consent, paragraphs: ["This game measures your personality."] },
    });
    expect(warnings.join("\n")).toMatch(/guardrail 8/);
  });
});
