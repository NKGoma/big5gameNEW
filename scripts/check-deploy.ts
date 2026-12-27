/**
 * Pre-deployment check for a research build. Fails (exit 1) on anything that must not reach
 * participants; warns about things to double-check.
 *
 *   npm run check-deploy [-- --app museum|workshop] [--public apps/<app>/public]
 *   npm run check-deploy -- --app workshop --public apps/workshop/deploy   (the research build's files)
 *   npm run check-deploy -- --app festival     (apps/festival/deploy: Lantern Night, one session)
 *   npm run check-deploy -- --app kite         (apps/kite/deploy: Wind Traveller's research settings)
 *   npm run check-deploy -- --app taxi         (apps/taxi/deploy: First Shift's research settings)
 *
 * Checks research.config.json and consent.json in the public folder that will be built (and the
 * artwork manifest for the museum), plus the build environment (VITE_ALLOW_DEBUG). Without
 * --app, the museum is checked.
 */
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConsentTextSchema,
  FestivalConfigSchema,
  KiteConfigSchema,
  TaxiConfigSchema,
  ResearchConfigSchema,
  WorkshopConfigSchema,
} from "@little-worlds/schema";
import { mapProblems } from "../apps/taxi/src/city/validate.ts";
import { appArg, type AppName } from "./app-arg.ts";
import { validateManifestFile } from "./validate-manifest.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface DeployReport {
  errors: string[];
  warnings: string[];
}

const TODO = /TO_?VERIFY/i;

/** Pure checks on already-parsed files; see checkDeployDir for the file-reading wrapper. */
export function checkDeploy(input: {
  /** Which app's config this is (default: museum). */
  app?: AppName;
  config: unknown;
  consent: unknown;
  manifestProblems: string[];
  manifestWarnings: string[];
  env: Record<string, string | undefined>;
}): DeployReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const app = input.app ?? "museum";
  if (app === "workshop") return checkWorkshop(input);
  const cfg = ResearchConfigSchema.safeParse(input.config);
  if (!cfg.success) {
    errors.push(
      `research.config.json is invalid: ${cfg.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  const consent = ConsentTextSchema.safeParse(input.consent);
  if (!consent.success) {
    errors.push(`consent.json is invalid: ${consent.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }

  if (cfg.success) {
    const c = cfg.data;
    commonConfigChecks(c, consent.success ? consent.data.version : null, errors, warnings);
    if (TODO.test(JSON.stringify(c.ratingScale))) errors.push("ratingScale still contains TO VERIFY text");
    // TO VERIFY items (OPEN_QUESTIONS.md / PRD §18) still at their PRD defaults: confirm, don't guess
    const scale = c.ratingScale;
    if (scale.points === 7 && scale.question === "How much do you like this painting?") {
      warnings.push(
        "open question 1: ratingScale is the PRD default; confirm question, anchors and counter against the published study",
      );
    }
    if (c.idleThresholdMs === 15000) warnings.push("open question 4: idleThresholdMs is the PRD default (15000); confirm");
  }

  consentChecks(consent, errors, warnings);
  for (const p of input.manifestProblems) errors.push(`manifest: ${p}`);
  if (input.manifestWarnings.some((w) => w.includes("placeholder"))) {
    errors.push("manifest: placeholder artworks are in place (development only, never use with participants)");
  }
  envChecks(input.env, errors);
  return { errors, warnings };
}

/** Little Workshop: the same shared checks, plus its own TO VERIFY defaults (workshop PRD §17). */
function checkWorkshop(input: { config: unknown; consent: unknown; env: Record<string, string | undefined> }): DeployReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cfg = WorkshopConfigSchema.safeParse(input.config);
  if (!cfg.success) {
    errors.push(
      `research.config.json is invalid: ${cfg.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  const consent = ConsentTextSchema.safeParse(input.consent);
  if (!consent.success) {
    errors.push(`consent.json is invalid: ${consent.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  if (cfg.success) {
    const c = cfg.data;
    commonConfigChecks(c, consent.success ? consent.data.version : null, errors, warnings);
    if (c.disciplineWindowMs === 180000) {
      warnings.push("workshop open question 1: disciplineWindowMs is the PRD default (180000); confirm");
    }
    if (c.modules.sanding)
      warnings.push(`workshop open question 3: the sanding cue is "${c.sandingGlow}" (pilot "faint" and "strong"); confirm`);
    if (c.idleThresholdMs === 15000) warnings.push("idleThresholdMs is the default (15000); confirm");
    if (c.modules.planningAids)
      warnings.push("modules.planningAids is on: an experimental module (PRD §7.3, default off); confirm");
  }
  consentChecks(consent, errors, warnings);
  envChecks(input.env, errors);
  return { errors, warnings };
}

/**
 * Lantern Night (Lantern Night spec §1, §7; R-F1): one session, one participant build from
 * `deploy/` (research.config.json and consent.json). The bonus is paid for real: the token rate
 * and its label must be set.
 */
export function checkFestival(input: {
  config: unknown;
  consent: unknown;
  /** Notes of the data files (svo-primary.json, delivery-menus.json): TO VERIFY while not confirmed. */
  dataNotes?: string[];
  env: Record<string, string | undefined>;
}): DeployReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cfg = FestivalConfigSchema.safeParse(input.config);
  const consent = ConsentTextSchema.safeParse(input.consent);
  if (!cfg.success) {
    errors.push(
      `research.config.json is invalid: ${cfg.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  if (!consent.success) {
    errors.push(`consent.json is invalid: ${consent.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  // settings of the two-day festival: ignored by the schema, so a leftover would go unnoticed
  for (const k of ["day", "afternoonMs", "deliveriesMs"])
    if (input.config && typeof input.config === "object" && k in input.config)
      errors.push(`${k} is set: Lantern Night is one session and no longer reads it; remove it (spec §7)`);
  if (cfg.success) {
    const c = cfg.data;
    commonConfigChecks(c, consent.success ? consent.data.version : null, errors, warnings);
    if (c.timeScale !== 1) errors.push(`timeScale is ${c.timeScale}: research builds run at 1 (the speed-up is for development)`);
    const on = Object.entries(c.modules)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (on.length > 0) errors.push(`modules ${on.join(", ")} are on: the P2 modules are not built yet (F9); keep them off`);
    if (c.seedPolicy === "session")
      warnings.push('seedPolicy is "session": a reload would change the participant\'s orders (SVO items, menus); confirm');
    if (c.profileEndpoint.trim() !== "")
      warnings.push("profileEndpoint is set but unused: Lantern Night is one session and keeps no boat profile; leave it empty");
    if (TODO.test(String(c.tokenRate)))
      errors.push("tokenRate is TO_VERIFY: the bonus is paid in real money; set the rate (open question 2)");
    if (TODO.test(c.tokenRateLabel)) errors.push("tokenRateLabel is TO_VERIFY: the summary would show it to participants");
    if (c.idleThresholdMs === 15000) warnings.push("idleThresholdMs is the default (15000); confirm");
    if (c.makingMs === 540000) warnings.push("makingMs is the spec default (540000, active time); confirm after the pilot");
    if (c.deliveryMs === 300000) warnings.push("deliveryMs is the spec default (300000, active time); confirm after the pilot");
    if (c.activityWatchMs === 30000) warnings.push("activityWatchMs is the default (30000); confirm after the feel playtest");
    if (c.groupDecisionWaitMs === 6000) warnings.push("groupDecisionWaitMs is the PRD default (6000); confirm");
    if (c.proximityRadius === 0.15) warnings.push("proximityRadius is the PRD default (0.15); confirm");
    if (c.cargoSpeedFactor === 0.208)
      warnings.push("cargoSpeedFactor is the default (0.208: about 20, 38 and 50 s trips); confirm");
  }
  if (consent.success) consentChecks(consent, errors, warnings);
  for (const n of input.dataNotes ?? [])
    if (/TO[ _]?VERIFY/i.test(n))
      warnings.push(`data file still marked TO VERIFY (confirm with the research team): ${n.slice(0, 70)}…`);
  envChecks(input.env, errors);
  return { errors, warnings };
}

/**
 * Wind Traveller (wind traveller PRD §11, §12; K8): the research settings in `deploy/`. Version A/B
 * randomized between participants (decided after K6), sequences counterbalanced, real time, the
 * optional cursor box in the consent text, and a debrief (§12.7).
 */
export function checkKite(input: {
  config: unknown;
  consent: unknown;
  /** Notes of the weather data files (weather-events.json, sequences): TO VERIFY while not confirmed. */
  dataNotes?: string[];
  env: Record<string, string | undefined>;
}): DeployReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cfg = KiteConfigSchema.safeParse(input.config);
  if (!cfg.success) {
    errors.push(
      `research.config.json is invalid: ${cfg.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  const consent = ConsentTextSchema.safeParse(input.consent);
  if (!consent.success) {
    errors.push(`consent.json is invalid: ${consent.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  if (cfg.success) {
    const c = cfg.data;
    commonConfigChecks(c, consent.success ? consent.data.version : null, errors, warnings);
    if (c.version !== "randomized")
      errors.push(
        `version is "${c.version}": the research build randomizes A/B between participants ("randomized"); a fixed version is for demo builds`,
      );
    if (c.sequencePolicy !== "counterbalanced")
      errors.push(`sequencePolicy is "${c.sequencePolicy}": research builds counterbalance the sequences ("counterbalanced")`);
    if (c.timeScale !== 1) errors.push(`timeScale is ${c.timeScale}: research builds run at 1 (the speed-up is for development)`);
    if (c.seedPolicy === "session")
      warnings.push('seedPolicy is "session": a reload would draw the version and the sequence again; confirm');
    if (c.retest) warnings.push("retest is true: this build plays the retest sequences R1/R2 (the test–retest subsample only)");
    const windows = { landscapeMs: 300000, baselineMs: 30000, resolutionMs: 20000, interruptionMs: 8000, recoveryMs: 45000 };
    const atDefault = Object.entries(windows)
      .filter(([k, v]) => c[k as keyof typeof windows] === v)
      .map(([k]) => k);
    if (atDefault.length > 0)
      warnings.push(`open question 2: ${atDefault.join(", ")} at the PRD defaults; confirm after the feasibility pilot`);
    if (c.idleThresholdMs === 15000) warnings.push("idleThresholdMs is the default (15000); confirm");
    if (c.kiteIdleMs === 45000) warnings.push("kiteIdleMs is the PRD default (45000); confirm");
    if (c.cursorHz !== 30) warnings.push(`cursorHz is ${c.cursorHz}: the PRD asks for 30; confirm`);
  }
  if (consent.success) {
    consentChecks(consent, errors, warnings);
    const k = consent.data;
    if (!k.optionalConsentLabel)
      errors.push("consent.json has no optionalConsentLabel: the cursor recording needs its own checkbox (PRD §9)");
    if (k.debrief.length === 0)
      errors.push("consent.json has no debrief: it must say the weather was scripted and the same for everyone (PRD §12.7)");
  }
  for (const n of input.dataNotes ?? [])
    if (/TO[ _]?VERIFY/i.test(n))
      warnings.push(`data file still marked TO VERIFY (confirm with the research team): ${n.slice(0, 70)}…`);
  envChecks(input.env, errors);
  return { errors, warnings };
}

/** First Shift's data files with a `note` (TO VERIFY until the research team confirms them). */
const TAXI_DATA = [
  "radio.json",
  "newspaper.json",
  "fares.json",
  "diner.json",
  "shift-script.json",
  "messages.json",
  "smalltalk.json",
  "channel.json",
  "robin.json",
  "voices.json",
];

/**
 * First Shift (first shift PRD §8, §11): the research settings in `deploy/`. The start station is
 * counterbalanced, real time, the consent text says that sound is part of the game (open question 5).
 */
export function checkTaxi(input: {
  config: unknown;
  consent: unknown;
  /** Notes of the data files (radio, newspaper, fares, diner): TO VERIFY while not confirmed. */
  dataNotes?: string[];
  /** What the map validator found (apps/taxi/src/city/validate.ts). */
  map?: string[];
  env: Record<string, string | undefined>;
}): DeployReport {
  const errors: string[] = (input.map ?? []).map((p) => `city map: ${p}`);
  const warnings: string[] = [];
  const cfg = TaxiConfigSchema.safeParse(input.config);
  if (!cfg.success) {
    errors.push(
      `research.config.json is invalid: ${cfg.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  const consent = ConsentTextSchema.safeParse(input.consent);
  if (!consent.success) {
    errors.push(`consent.json is invalid: ${consent.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  if (cfg.success) {
    const c = cfg.data;
    commonConfigChecks(c, consent.success ? consent.data.version : null, errors, warnings);
    if (c.startStationPolicy !== "counterbalanced")
      errors.push(
        `startStationPolicy is "${c.startStationPolicy}": research builds counterbalance the first station ("counterbalanced")`,
      );
    if (c.robin.script !== "counterbalanced")
      errors.push(`robin.script is "${c.robin.script}": research builds draw version A or B per participant ("counterbalanced")`);
    if (c.robin.settingsMaxMs > 20000)
      errors.push(`robin.settingsMaxMs is ${c.robin.settingsMaxMs}: break 3 grows by 20 s at most (v3 PRD §4)`);
    if (c.robin.answerMs === 8000) warnings.push("robin.answerMs is the PRD default (8000); confirm after the playtest");
    if (c.timeScale !== 1) errors.push(`timeScale is ${c.timeScale}: research builds run at 1 (the speed-up is for development)`);
    if (c.seedPolicy === "session")
      warnings.push('seedPolicy is "session": a reload would draw the counterbalancing again; confirm');
    if (c.idleThresholdMs === 20000) warnings.push("idleThresholdMs is the PRD default (20000); confirm");
    if (c.puzzleMaxMs === 30000) warnings.push("puzzleMaxMs is the default for breaks of 95 s (30000); confirm");
    if (!c.driving.confirmed)
      warnings.push("driving: thresholds for hard brakes and steering reversals are not confirmed yet (v2 PRD §17.4)");
  }
  if (consent.success) {
    consentChecks(consent, errors, warnings);
    if (!/sound/i.test(consent.data.paragraphs.join(" ")))
      errors.push("consent.json does not say that sound is part of the game (first shift PRD §13.5)");
    if (consent.data.debrief.length === 0) errors.push("consent.json has no debrief");
  }
  for (const n of input.dataNotes ?? [])
    if (/TO[ _]?VERIFY/i.test(n))
      warnings.push(`data file still marked TO VERIFY (confirm with the research team): ${n.slice(0, 70)}…`);
  envChecks(input.env, errors);
  return { errors, warnings };
}

/** Checks every app's config needs: study id, consent version, endpoint, origins, redirect, devices. */
function commonConfigChecks(
  c: {
    studyId: string;
    consentVersion: string;
    showConsent: boolean;
    logEndpoint: string;
    allowedOrigins: string[];
    completionRedirectUrl: string;
    allowedDevices: string[];
  },
  consentVersion: string | null,
  errors: string[],
  warnings: string[],
): void {
  if (c.studyId === "dev") errors.push('studyId is "dev": set the study id (or pass ?study= in every link)');
  if (TODO.test(c.studyId)) errors.push(`studyId is "${c.studyId}": set the study id`);
  if (TODO.test(c.consentVersion)) errors.push(`consentVersion is "${c.consentVersion}": set the approved version`);
  if (!c.showConsent)
    warnings.push("showConsent is false: only if consent is collected before the game (e.g. on the recruitment platform)");
  if (c.logEndpoint.trim() === "") {
    errors.push("logEndpoint is empty: events would only go to the browser console");
  } else {
    try {
      const u = new URL(c.logEndpoint);
      if (u.protocol !== "https:") errors.push(`logEndpoint must use https (got ${u.protocol})`);
    } catch {
      errors.push(`logEndpoint is not a URL: ${c.logEndpoint}`);
    }
  }
  if (c.allowedOrigins.length === 0) {
    errors.push("allowedOrigins is empty: the log server would refuse the game's requests (CORS)");
  }
  for (const o of c.allowedOrigins) {
    try {
      const u = new URL(o);
      if (u.origin !== o) errors.push(`allowedOrigins entry "${o}" must be a bare origin like https://game.example.org`);
      else if (u.protocol !== "https:") errors.push(`allowedOrigins entry "${o}" must use https`);
    } catch {
      errors.push(`allowedOrigins entry "${o}" is not a URL`);
    }
  }
  if (TODO.test(c.completionRedirectUrl)) {
    errors.push(`completionRedirectUrl is "${c.completionRedirectUrl}": set the platform's completion link (or "" for none)`);
  } else if (c.completionRedirectUrl.trim() === "") {
    warnings.push("completionRedirectUrl is empty: participants are not sent back to the platform");
  } else {
    try {
      if (new URL(c.completionRedirectUrl).protocol !== "https:") errors.push("completionRedirectUrl must use https");
    } catch {
      errors.push(`completionRedirectUrl is not a URL: ${c.completionRedirectUrl}`);
    }
  }
  if (c.allowedDevices.includes("mobile")) {
    warnings.push(
      "allowedDevices includes mobile: the research default is desktop only (on a phone the museum archive scrolls and the workshop is not designed for touch); confirm",
    );
  }
  if (consentVersion !== null && consentVersion !== c.consentVersion) {
    errors.push(`consent.json version "${consentVersion}" differs from consentVersion "${c.consentVersion}"`);
  }
}

function consentChecks(consent: ReturnType<typeof ConsentTextSchema.safeParse>, errors: string[], warnings: string[]): void {
  if (!consent.success) return;
  const k = consent.data;
  if (k.placeholder) errors.push('consent.json is still the placeholder ("placeholder": true)');
  if (TODO.test(JSON.stringify(k))) errors.push("consent.json still contains TO VERIFY text");
  // universal guardrail 5: never hint that personality is measured, beyond the general consent text
  if (/personality|openness|conscientious|big five|trait/i.test([k.title, ...k.paragraphs].join(" "))) {
    warnings.push(
      "consent text mentions personality / a trait: universal guardrail 5 (museum guardrail 8) asks that play is not framed as a test; check with the ethics board",
    );
  }
}

function envChecks(env: Record<string, string | undefined>, errors: string[]): void {
  if (env.VITE_ALLOW_DEBUG === "true") errors.push("VITE_ALLOW_DEBUG=true: the debug console would be available to participants");
}

export async function checkDeployDir(
  publicDir: string,
  env: Record<string, string | undefined>,
  app: AppName = "museum",
): Promise<DeployReport> {
  const read = async (p: string): Promise<unknown> => JSON.parse(await readFile(join(publicDir, p), "utf8"));
  if (app === "festival") {
    const data = join(root, "apps", "festival", "data");
    const note = async (f: string) => (JSON.parse(await readFile(join(data, f), "utf8")) as { note: string }).note;
    return checkFestival({
      config: await read("research.config.json"),
      consent: await read("consent.json"),
      dataNotes: [await note("svo-primary.json"), await note("delivery-menus.json")],
      env,
    });
  }
  if (app === "kite") {
    const data = join(root, "apps", "kite", "data");
    const note = async (f: string) => (JSON.parse(await readFile(join(data, f), "utf8")) as { note: string }).note;
    return checkKite({
      config: await read("research.config.json"),
      consent: await read("consent.json"),
      dataNotes: [
        await note("weather-events.json"),
        ...(await Promise.all(["S1", "S2", "R1", "R2"].map((id) => note(`sequences/${id}.json`)))),
      ],
      env,
    });
  }
  if (app === "taxi") {
    const data = join(root, "apps", "taxi", "data");
    const note = async (f: string) => (JSON.parse(await readFile(join(data, f), "utf8")) as { note: string }).note;
    return checkTaxi({
      config: await read("research.config.json"),
      consent: await read("consent.json"),
      // the tip pool uses the festival's payoffs
      dataNotes: await Promise.all([...TAXI_DATA, "../../festival/data/svo-primary.json"].map(note)),
      map: mapProblems(),
      env,
    });
  }
  if (app === "workshop") {
    return checkDeploy({
      app,
      config: await read("research.config.json"),
      consent: await read("consent.json"),
      manifestProblems: [],
      manifestWarnings: [],
      env,
    });
  }
  const manifest = await validateManifestFile(join(publicDir, "artworks", "manifest.json"));
  return checkDeploy({
    config: await read("research.config.json"),
    consent: await read("consent.json"),
    manifestProblems: manifest.problems,
    manifestWarnings: manifest.warnings,
    env,
  });
}

async function main(): Promise<void> {
  const [app] = appArg(process.argv.slice(2), { allowed: ["museum", "workshop", "festival", "kite", "taxi"] }) as [AppName];
  const i = process.argv.indexOf("--public");
  // the festival, the kite and the taxi are checked from their deploy folders; public/ holds development settings
  const fallback = join(root, "apps", app, app === "festival" || app === "kite" || app === "taxi" ? "deploy" : "public");
  const publicDir = resolve(i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback);
  const { errors, warnings } = await checkDeployDir(publicDir, process.env, app);
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length > 0) {
    console.error(`Not ready for participants (${publicDir}):\n  - ${errors.join("\n  - ")}`);
    process.exit(1);
  }
  console.log(`Ready to deploy (${publicDir})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
