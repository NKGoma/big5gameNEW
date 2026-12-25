import { PayloadSchemas, type EventType } from "@little-worlds/schema";
/** Test helper: why the shared schema would reject this event (null: it is fine). */
export function eventProblem(type: string, payload: unknown): string | null {
  const r = PayloadSchemas[type as EventType].safeParse(payload);
  return r.success ? null : `${type}: ${JSON.stringify(r.error.issues.slice(0, 2))}`;
}
