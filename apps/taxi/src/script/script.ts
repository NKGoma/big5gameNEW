import { TaxiScriptSchema, type FareMoment, type FareScript, type TaxiScript } from "@little-worlds/schema";
import data from "../../data/shift-script.json";
import { scriptProblems } from "./validate.ts";

/** Reads a shift script and refuses one that breaks a rule of the PRD. */
export function readScript(raw: unknown): TaxiScript {
  const script = TaxiScriptSchema.parse(raw);
  const bad = scriptProblems(script);
  if (bad.length > 0) throw new Error(`data/shift-script.json breaks the rules of the shift:\n- ${bad.join("\n- ")}`);
  return script;
}

export const SCRIPT = readScript(data);

export const fareScript = (fare: number): FareScript => {
  const f = SCRIPT.fares[fare - 1];
  if (!f) throw new Error(`no fare ${fare} in the shift script`);
  return f;
};

type Kind = FareMoment["kind"];
/** The moment of this kind on a fare, if the script has one there. */
export function momentOf<K extends Kind>(fare: number, kind: K): Extract<FareMoment, { kind: K }> | undefined {
  const f = SCRIPT.fares[fare - 1];
  if (!f) return undefined;
  const every: FareMoment[] = [...f.beforePickup, ...f.withPassenger, ...f.atDropOff, ...(f.toDiner ?? []), ...f.baseLoad];
  return every.find((m): m is Extract<FareMoment, { kind: K }> => m.kind === kind);
}

export const breakScript = (no: number) => {
  const b = SCRIPT.breaks[no - 1];
  if (!b) throw new Error(`no break ${no} in the shift script`);
  return b;
};
