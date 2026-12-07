import { REQUEST_IDS, type RequestId, type StationId, type ToolId } from "@little-worlds/schema";

/**
 * The villagers' requests (workshop PRD §7.1). Identical for every player: the same three
 * requests, worded the same way, offered at the same three moments, each a small item made in
 * two steps with tools every station has out on its wall.
 *
 * Each request is offered on arrival at its station, before building starts, and never after a
 * test: the time after the test is the main tidying window and stays uninterrupted.
 */

export interface RequestStep {
  tool: ToolId;
}

export interface RequestDef {
  id: RequestId;
  /** The item's name (keyboard menu, accessible labels). */
  item: string;
  /** What the villager says. Wording: PRD open question 2 (neutral, no obligation framing). */
  offerText: string;
  /** Offered on arrival at this station (after station_enter, before any building). */
  arrival: StationId;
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
    arrival: 1,
    villager: 1,
    steps: STEPS,
  },
  {
    id: "whistle",
    item: "Whistle",
    offerText: "Could you make me a small wooden whistle for the festival? No rush.",
    arrival: 2,
    villager: 3,
    steps: STEPS,
  },
  {
    id: "yoyo",
    item: "Yo-yo",
    offerText: "Could you make me a small yo-yo for the festival? No rush.",
    arrival: 3,
    villager: 5,
    steps: STEPS,
  },
];

/** The two answers (PRD §7.1, decided). Neither is preselected; their left/right order is counterbalanced. */
export const ACCEPT_LABEL = "Sure";
export const DECLINE_LABEL = "Sorry, not this time";

export function requestDef(id: RequestId): RequestDef {
  return REQUESTS.find((r) => r.id === id)!;
}

/** The request offered on arrival at this station, if any. */
export function requestOnArrival(stationId: StationId): RequestDef | null {
  return REQUESTS.find((r) => r.arrival === stationId) ?? null;
}

// the data covers exactly the schema's request ids, in order
if (REQUESTS.map((r) => r.id).join() !== REQUEST_IDS.join()) throw new Error("REQUESTS must follow REQUEST_IDS");
