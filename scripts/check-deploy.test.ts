import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import baseConfig from "../apps/museum/public/research.config.json" with { type: "json" };
import baseConsent from "../apps/museum/public/consent.json" with { type: "json" };
import workshopConfig from "../apps/workshop/public/research.config.json" with { type: "json" };
import workshopConsent from "../apps/workshop/public/consent.json" with { type: "json" };
import { checkDeploy, checkDeployDir } from "./check-deploy.ts";

const appsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "apps");
const publicDir = join(appsDir, "museum", "public");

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

describe("check-deploy --app workshop", () => {
  const production = {
    studyId: "pilot1",
    consentVersion: "ethics-2027-01",
    logEndpoint: "https://log.example.org/events",
    allowedOrigins: ["https://game.example.org"],
    completionRedirectUrl: "https://platform.example/done?pid={pid}",
  };
  const readyWorkshop = {
    app: "workshop" as const,
    config: { ...workshopConfig, ...production },
    consent: { ...workshopConsent, version: "ethics-2027-01", placeholder: false },
    manifestProblems: [],
    manifestWarnings: [],
    env: {},
  };

  it("the workshop as shipped is not ready for participants, for the right reasons", async () => {
    const { errors } = await checkDeployDir(join(appsDir, "workshop", "public"), {}, "workshop");
    const text = errors.join("\n");
    expect(text).toMatch(/studyId is "dev"/);
    expect(text).toMatch(/consentVersion/);
    expect(text).toMatch(/logEndpoint is empty/);
    expect(text).toMatch(/allowedOrigins is empty/);
    expect(text).toMatch(/consent.json is still the placeholder/);
    expect(text).not.toMatch(/manifest/);
  });

  it("the workshop's production template (apps/workshop/deploy) is refused until the research settings are filled in", async () => {
    const { errors, warnings } = await checkDeployDir(join(appsDir, "workshop", "deploy"), {}, "workshop");
    const text = errors.join("\n");
    expect(text).toMatch(/studyId is "TO_VERIFY"/);
    expect(text).toMatch(/consentVersion is "TO_VERIFY"/);
    expect(text).toMatch(/logEndpoint is not a URL/);
    expect(text).toMatch(/allowedOrigins entry "TO_VERIFY" is not a URL/);
    expect(text).toMatch(/completionRedirectUrl is "TO_VERIFY"/);
    expect(text).toMatch(/consent.json is still the placeholder/);
    // the PRD defaults it ships with are listed for confirmation
    expect(warnings.join("\n")).toMatch(/disciplineWindowMs/);
    // the research modules: commitments, sanding and the train set on, the planning aids off
    const config = JSON.parse(readFileSync(join(appsDir, "workshop", "deploy", "research.config.json"), "utf8"));
    expect(config.modules).toEqual({ commitments: true, sanding: true, trainSet: true, planningAids: false });
    expect(config.allowedDevices).toEqual(["desktop"]);
  });

  it("refuses a completion link that is not an https URL", () => {
    const bad = (url: string) =>
      checkDeploy({ ...readyWorkshop, config: { ...readyWorkshop.config, completionRedirectUrl: url } }).errors.join("\n");
    expect(bad("http://platform.example/done")).toMatch(/completionRedirectUrl must use https/);
    expect(bad("done")).toMatch(/completionRedirectUrl is not a URL/);
  });

  it("a complete workshop setup passes, with the TO VERIFY defaults as warnings", () => {
    const { errors, warnings } = checkDeploy(readyWorkshop);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      expect.stringMatching(/disciplineWindowMs/),
      expect.stringMatching(/sanding cue is "faint"/),
      expect.stringMatching(/idleThresholdMs/),
    ]);
    const confirmed = checkDeploy({
      ...readyWorkshop,
      config: { ...readyWorkshop.config, disciplineWindowMs: 120000, idleThresholdMs: 20000 },
    });
    // the cue strength is a pilot condition, not a default to replace: it stays in the report
    expect(confirmed).toEqual({ errors: [], warnings: [expect.stringMatching(/sanding cue/)] });
    const noSanding = checkDeploy({
      ...readyWorkshop,
      config: {
        ...readyWorkshop.config,
        disciplineWindowMs: 120000,
        idleThresholdMs: 20000,
        modules: { ...readyWorkshop.config.modules, sanding: false },
      },
    });
    expect(noSanding).toEqual({ errors: [], warnings: [] });
  });

  it("flags a museum config passed as the workshop's, and the experimental planning aids", () => {
    const wrong = checkDeploy({ ...readyWorkshop, config: { ...ready.config } });
    expect(wrong.errors.join("\n")).toMatch(/research.config.json is invalid/);
    const aids = checkDeploy({
      ...readyWorkshop,
      config: { ...readyWorkshop.config, modules: { ...readyWorkshop.config.modules, planningAids: true } },
    });
    expect(aids.warnings.join("\n")).toMatch(/planningAids is on/);
  });
});
