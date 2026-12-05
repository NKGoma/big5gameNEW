import { REQUEST_IDS, type RequestId, type StationId, type ToolId } from "@little-worlds/schema";

/**
 * The villagers' requests (workshop PRD §7.1). Identical for every player: the same three
 * requests, worded the same way, offered at the same three moments, each a small item made in
 * two steps with tools every station has out on its wall.
 */

/** When a request is offered: before station 1, or when the test at station 1 or 2 has played. */
export type OfferMoment = { kind: "before-first-station" } | { kind: "after-test"; stationId: StationId };

export interface RequestStep {
  tool: ToolId;
}

export interface RequestDef {
  id: RequestId;
  /** The item's name (keyboard menu, accessible labels). */
  item: string;
  /** What the villager says. Wording: PRD open question 2 (neutral, no obligation framing). */
  offerText: string;
  moment: OfferMoment;
  /** Index into VILLAGER_LOOKS: who asks, and who receives the item at the festival. */
  villager: number;
  steps: readonly [RequestStep, RequestStep];
}

/**
 * Both steps use the saw and then the hammer: tools that all three projects need, so making an
 * item never takes out a tool the station's project does not use (no extra tools out), uses no
 * tin and leaves no scraps. The Orderliness residue stays the same whether or not items are made,
 * except that a tool used on an item is out again until it is put back.
 */
const STEPS: readonly [RequestStep, RequestStep] = [{ tool: "saw" }, { tool: "hammer" }];

export const REQUESTS: readonly RequestDef[] = [
  {
    id: "top",
    item: "Spinning top",
    offerText: "Could you make me a small spinning top for the festival? No rush.",
    moment: { kind: "before-first-station" },
    villager: 1,
    steps: STEPS,
  },
  {
    id: "whistle",
    item: "Whistle",
    offerText: "Could you make me a small wooden whistle for the festival? No rush.",
    moment: { kind: "after-test", stationId: 1 },
    villager: 3,
    steps: STEPS,
  },
  {
    id: "yoyo",
    item: "Yo-yo",
    offerText: "Could you make me a small yo-yo for the festival? No rush.",
    moment: { kind: "after-test", stationId: 2 },
    villager: 5,
    steps: STEPS,
  },
];

/** The two answers, in this order for every request (PRD §7.1). Neither is preselected. */
export const ACCEPT_LABEL = "Sure";
export const DECLINE_LABEL = "Sorry, not this time";

export function requestDef(id: RequestId): RequestDef {
  return REQUESTS.find((r) => r.id === id)!;
}

/** The request offered when the test at this station has played, if any. */
export function requestAfterTest(stationId: StationId): RequestDef | null {
  return REQUESTS.find((r) => r.moment.kind === "after-test" && r.moment.stationId === stationId) ?? null;
}

export const FIRST_REQUEST: RequestDef = REQUESTS.find((r) => r.moment.kind === "before-first-station")!;

// the data covers exactly the schema's request ids, in order
if (REQUESTS.map((r) => r.id).join() !== REQUEST_IDS.join()) throw new Error("REQUESTS must follow REQUEST_IDS");
