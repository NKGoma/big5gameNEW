import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import baseConfig from "../apps/museum/public/research.config.json" with { type: "json" };
import baseConsent from "../apps/museum/public/consent.json" with { type: "json" };
import workshopConfig from "../apps/workshop/public/research.config.json" with { type: "json" };
import workshopConsent from "../apps/workshop/public/consent.json" with { type: "json" };
import festivalDay1 from "../apps/festival/deploy/day1/research.config.json" with { type: "json" };
import festivalDay2 from "../apps/festival/deploy/day2/research.config.json" with { type: "json" };
import festivalConsent from "../apps/festival/deploy/day1/consent.json" with { type: "json" };
import kiteConfig from "../apps/kite/deploy/research.config.json" with { type: "json" };
import kiteConsent from "../apps/kite/deploy/consent.json" with { type: "json" };
import { checkDeploy, checkDeployDir, checkFestival, checkKite } from "./check-deploy.ts";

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
    // the real 24 artworks are in place (research decision 2)
    expect(text).not.toMatch(/placeholder artworks/);
  });

  it("placeholder artworks are refused", () => {
    const { errors } = checkDeploy({
      ...ready,
      manifestWarnings: ["aw_01: placeholder artwork (development only, never use with participants)"],
    });
    expect(errors.join("\n")).toMatch(/placeholder artworks are in place/);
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

describe("check-deploy: Lantern Festival (both days)", () => {
  const shared = {
    studyId: "fest1",
    consentVersion: "ethics-2027-02",
    logEndpoint: "https://log.example.org/events",
    profileEndpoint: "https://log.example.org/profile",
    allowedOrigins: ["https://game.example.org"],
  };
  const consent = { ...festivalConsent, version: "ethics-2027-02", placeholder: false };
  const ready = () => ({
    days: {
      1: { config: { ...festivalDay1, ...shared, completionRedirectUrl: "https://platform.example/day1" }, consent },
      2: {
        config: {
          ...festivalDay2,
          ...shared,
          completionRedirectUrl: "https://platform.example/day2",
          tokenRate: 0.01,
          tokenRateLabel: "1 penny per token",
        },
        consent,
      },
    } as Record<1 | 2, { config: Record<string, unknown>; consent: unknown }>,
    env: {},
  });

  it("the shipped deploy folder is not ready, for the right reasons", async () => {
    const { errors, warnings } = await checkDeployDir(join(appsDir, "festival", "deploy"), {}, "festival");
    const text = errors.join("\n");
    for (const day of [1, 2]) {
      expect(text).toMatch(new RegExp(`day ${day}: studyId is "TO_VERIFY"`));
      expect(text).toMatch(new RegExp(`day ${day}: profileEndpoint is "TO_VERIFY"`));
      expect(text).toMatch(new RegExp(`day ${day}: consent.json is still the placeholder`));
    }
    expect(text).toMatch(/day 2: tokenRate is TO_VERIFY/);
    expect(text).not.toMatch(/day 1: tokenRate/);
    expect(warnings.join("\n")).toMatch(/data file still marked TO VERIFY/);
  });

  it("filled in, both days pass (with warnings for the defaults to confirm)", () => {
    const { errors, warnings } = checkFestival(ready());
    expect(errors).toEqual([]);
    expect(warnings.join("\n")).toMatch(/afternoonMs is the PRD default/);
    expect(warnings.join("\n")).toMatch(/cargoSpeedFactor is the default/);
  });

  it("refuses a sped-up clock, modules that are not built, a wrong day, and days that are not one study", () => {
    const r = ready();
    r.days[1].config = { ...r.days[1].config, timeScale: 4, modules: { echoes: true, compensation: false, conflicts: false } };
    r.days[2].config = { ...r.days[2].config, day: 1, studyId: "other" };
    const text = checkFestival(r).errors.join("\n");
    expect(text).toMatch(/day 1: timeScale is 4/);
    expect(text).toMatch(/day 1: modules echoes are on/);
    expect(text).toMatch(/day 2: day is 1 in the day 2 folder/);
    expect(text).toMatch(/studyId differs between day 1 and day 2/);
  });

  it("warns when both days share one completion link or keep no profile", () => {
    const r = ready();
    r.days[2].config = { ...r.days[2].config, completionRedirectUrl: "https://platform.example/day1" };
    r.days[1].config = { ...r.days[1].config, profileEndpoint: "" };
    r.days[2].config = { ...r.days[2].config, profileEndpoint: "" };
    const { warnings } = checkFestival(r);
    expect(warnings.join("\n")).toMatch(/same for both days/);
    expect(warnings.join("\n")).toMatch(/profileEndpoint is empty/);
  });
});

describe("check-deploy: Wind Traveller", () => {
  const ready = () => ({
    config: {
      ...kiteConfig,
      studyId: "kite1",
      consentVersion: "ethics-2027-03",
      logEndpoint: "https://log.example.org/events",
      allowedOrigins: ["https://game.example.org"],
      completionRedirectUrl: "https://platform.example/kite",
    } as Record<string, unknown>,
    consent: { ...kiteConsent, version: "ethics-2027-03", placeholder: false } as Record<string, unknown>,
    env: {},
  });

  it("the shipped deploy folder is not ready, for the right reasons, and randomizes the version", async () => {
    const { errors, warnings } = await checkDeployDir(join(appsDir, "kite", "deploy"), {}, "kite");
    const text = errors.join("\n");
    expect(text).toMatch(/studyId is "TO_VERIFY"/);
    expect(text).toMatch(/consent.json is still the placeholder/);
    expect(text).not.toMatch(/version is/);
    expect(kiteConfig.version).toBe("randomized");
    expect(warnings.join("\n")).toMatch(/data file still marked TO VERIFY/);
  });

  it("filled in, it passes (with warnings for the PRD defaults to confirm)", () => {
    const { errors, warnings } = checkKite(ready());
    expect(errors).toEqual([]);
    expect(warnings.join("\n")).toMatch(/open question 2: landscapeMs, baselineMs/);
  });

  it("refuses a fixed version, a fixed sequence, a sped-up clock, debug builds", () => {
    const r = ready();
    r.config = { ...r.config, version: "A", sequencePolicy: "S1", timeScale: 4 };
    const text = checkKite({ ...r, env: { VITE_ALLOW_DEBUG: "true" } }).errors.join("\n");
    expect(text).toMatch(/version is "A"/);
    expect(text).toMatch(/sequencePolicy is "S1"/);
    expect(text).toMatch(/timeScale is 4/);
    expect(text).toMatch(/VITE_ALLOW_DEBUG/);
  });

  it("refuses consent text without the cursor checkbox or without a debrief (PRD §9, §12.7)", () => {
    const r = ready();
    const { optionalConsentLabel: _, ...noBox } = r.consent;
    const text = checkKite({ ...r, consent: { ...noBox, debrief: [] } }).errors.join("\n");
    expect(text).toMatch(/optionalConsentLabel/);
    expect(text).toMatch(/no debrief/);
  });

  it("warns for a retest build and a per-session seed", () => {
    const r = ready();
    r.config = { ...r.config, retest: true, seedPolicy: "session" };
    const text = checkKite(r).warnings.join("\n");
    expect(text).toMatch(/retest is true/);
    expect(text).toMatch(/seedPolicy is "session"/);
  });
});
