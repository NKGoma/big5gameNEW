import type { RobinSlot, RobinTask } from "@little-worlds/schema";
import { FACTORY, deliveryMode, isMistake } from "./rules.ts";

export type LoadOf = (fare: number) => "calm" | "busy";

/** The balance rules of v3 PRD §6 for one version: which event comes in which slot. Empty: all kept. */
export function balanceProblems(
  slots: readonly RobinSlot[],
  order: readonly string[],
  events: readonly RobinTask[],
  loadOf: LoadOf,
): string[] {
  const bad: string[] = [];
  const need = (ok: boolean, text: string) => void (ok || bad.push(text));
  const placed = order.flatMap((id, i) => {
    const event = events.find((e) => e.id === id);
    return event && slots[i] ? [{ event, slot: slots[i], load: loadOf(slots[i].fare) }] : [];
  });
  need(placed.length === 12 && order.length === 12 && new Set(order).size === 12, "12 scored events, each once");
  const n = (test: (p: (typeof placed)[number]) => boolean) => placed.filter(test).length;
  need(n((p) => p.load === "busy") === 6, "6 busy and 6 calm");
  for (const cell of ["money_low", "money_high", "social_low", "social_high"] as const)
    need(n((p) => p.event.cell === cell) === 3, `3 events in ${cell}`);
  for (const half of ["calibration", "truth"] as const) {
    const inHalf = (test: (p: (typeof placed)[number]) => boolean) => n((p) => p.event.half === half && test(p));
    need(inHalf(() => true) === 6, `${half}: 6 events`);
    need(inHalf((p) => p.event.kind === "payment") === 3, `${half}: 3 money and 3 social`);
    need(inHalf((p) => p.event.cell?.endsWith("_low") === true) === 3, `${half}: 3 low and 3 high`);
    need(inHalf((p) => p.load === "busy") === 3, `${half}: 3 busy and 3 calm`);
    need(inHalf((p) => isMistake(p.event)) === 1, `${half}: one mistake`);
  }
  const fareOf = (kind: RobinTask["kind"]) => placed.find((p) => isMistake(p.event) && p.event.kind === kind)?.slot.fare;
  need(fareOf("payment") === 4 && fareOf("message") === 7, "the garage's mistake on fare 4, the curt message on fare 7");
  // the first fares run on the factory rule: done, done, done, asked, in both versions (PRD §3)
  const first = placed.filter((p) => p.slot.fare <= 4).map((p) => deliveryMode(p.event, FACTORY));
  need(first.join() === "done,done,done,question", "fares 2 to 4: three times done alone, then a question");
  return bad;
}

const orders = <T>(xs: readonly T[]): T[][] =>
  xs.length === 0 ? [[]] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));

/**
 * Version B (v3 PRD §6): events trade places within their cell, so that as many as possible come at
 * another time than in version A while every balance rule still holds. The first such order counts, so
 * the search always ends the same way; the result is written into the script, and a test repeats it.
 */
export function findVersionB(
  slots: readonly RobinSlot[],
  a: readonly string[],
  events: readonly RobinTask[],
  loadOf: LoadOf,
): string[] {
  const cellOf = (id: string) => events.find((e) => e.id === id)!.cell;
  const cells = [...new Set(a.map(cellOf))];
  const places = cells.map((c) => a.flatMap((id, i) => (cellOf(id) === c ? [i] : [])));
  let best = [...a];
  let moved = 0;
  const go = (k: number, now: string[]) => {
    if (k === cells.length) {
      const m = now.filter((id, i) => id !== a[i]).length;
      if (m > moved && balanceProblems(slots, now, events, loadOf).length === 0) [best, moved] = [now, m];
      return;
    }
    const at = places[k]!;
    for (const o of orders(at.map((i) => a[i]!))) {
      const next = [...now];
      at.forEach((i, j) => (next[i] = o[j]!));
      go(k + 1, next);
    }
  };
  go(0, [...a]);
  return best;
}
