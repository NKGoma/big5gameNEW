/**
 * Pre-deployment check for a research build. Fails (exit 1) on anything that must not reach
 * participants; warns about things to double-check.
 *
 *   npm run check-deploy [-- --app museum|workshop] [--public apps/<app>/public]
 *   npm run check-deploy -- --app workshop --public apps/workshop/deploy   (the research build's files)
 *
 * Checks research.config.json and consent.json in the public folder that will be built (and the
 * artwork manifest for the museum), plus the build environment (VITE_ALLOW_DEBUG). Without
 * --app, the museum is checked.
 */
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ConsentTextSchema, ResearchConfigSchema, WorkshopConfigSchema } from "@little-worlds/schema";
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
  // the festival's production checks come with its research deployment (milestone F8)
  const [app] = appArg(process.argv.slice(2), { allowed: ["museum", "workshop"] }) as [AppName];
  const i = process.argv.indexOf("--public");
  const publicDir = resolve(i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : join(root, "apps", app, "public"));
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
