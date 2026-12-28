import { BREAK_ITEMS, type BreakItem, type FareMoment, type FareScript, type TaxiScript } from "@little-worlds/schema";
import { robinProblems } from "../robin/validate.ts";

/**
 * How long each thing needs the player's attention, in seconds; none may overlap another. The cut-off:
 * up to 2 s until the cab is rolling, 1.7 s until the other car is in front, 6 s for the answer.
 */
export const SPAN_S = { small_talk: 10, cut_off: 10, jam: 15, flat: 8, message: 4, call: 4, channel: 10 } as const;

/** PRD §3: moments of a fare. The litter and small talk are its base load, the ride offer decides who rides. */
export const moments = (f: FareScript): FareMoment[] =>
  [...f.beforePickup, ...f.withPassenger, ...f.atDropOff, ...(f.toDiner ?? [])].filter((m) => m.kind !== "ride_offer");

const all = (f: FareScript): FareMoment[] => [
  ...f.beforePickup,
  ...f.withPassenger,
  ...f.atDropOff,
  ...(f.toDiner ?? []),
  ...f.baseLoad,
];
const has = (f: FareScript, kind: FareMoment["kind"]) => all(f).some((m) => m.kind === kind);

const FARES = 10;
/** PRD §5–§9: opportunities per kind over the whole shift. */
const COUNTS: Partial<Record<FareMoment["kind"], number>> = {
  stranded: 3,
  ride_offer: 3,
  message: 6,
  setback: 2,
  cut_off: 2,
  forgotten_item: 3,
  fuel: 3,
  short_of_money: 3,
  small_talk: 4,
  litter: 5,
};
const PER_BREAK: { item: BreakItem; breaks: number }[] = [
  { item: "seat", breaks: 4 },
  { item: "jukebox", breaks: 4 },
  { item: "newspaper", breaks: 4 },
  { item: "closing", breaks: 4 },
  { item: "meal", breaks: 1 },
  { item: "dish", breaks: 3 },
  { item: "puzzle", breaks: 3 },
  { item: "voucher", breaks: 1 },
  { item: "robin_install", breaks: 1 },
  { item: "robin_setup", breaks: 1 },
  { item: "robin_settings", breaks: 1 },
];
const ORDER: readonly BreakItem[] = BREAK_ITEMS;

interface Span {
  what: string;
  from: number;
  to: number;
}
const spans = (script: TaxiScript, f: FareScript): Span[] => {
  const out: Span[] = [];
  const add = (what: string, from: number, length: number) => out.push({ what, from, to: from + length });
  for (const m of [...f.withPassenger, ...f.baseLoad]) {
    if (m.kind === "setback") add(m.setback, m.atS, SPAN_S[m.setback]);
    else if (m.kind !== "litter") add(m.kind, m.atS, SPAN_S[m.kind]);
  }
  if (f.call) add("dispatch call", f.call.atS, SPAN_S.call);
  for (const q of script.channel) if (q.fare === f.fare) add("channel question", q.atS, SPAN_S.channel);
  return out.sort((a, b) => a.from - b.from);
};

/** Every scheduling rule of PRD §1 and §3, the counts of §5–§9, and Robin's rules (v3 PRD §6, §10). An empty list means the script is fine. */
export function scriptProblems(script: TaxiScript): string[] {
  const bad: string[] = [];
  const need = (ok: boolean, text: string) => void (ok || bad.push(text));
  const fares = script.fares;

  need(fares.length === FARES && fares.every((f, i) => f.fare === i + 1), `fares 1 to ${FARES}, in order`);
  for (const f of fares) {
    const at = `fare ${f.fare}`;
    const calm = f.type === "calm";
    const shared = has(f, "ride_offer");
    need((f.route === "fixed") === (f.fare === 1), `${at}: fare 1 has a fixed route, every later fare a choice`);
    need(f.withPassenger.length <= (calm ? 2 : 1), `${at}: at most ${calm ? 2 : 1} moments with the passenger`);
    need(moments(f).length <= 3, `${at}: at most 3 special moments`);
    need(!(shared && has(f, "stranded")), `${at}: no stranded person on a shared-ride fare`);
    need(!(shared && has(f, "litter")), `${at}: no litter on a shared-ride fare`);
    need(!has(f, "small_talk") || (calm && !shared), `${at}: small talk only on calm solo fares`);
    need((f.call !== undefined) === !calm, `${at}: one dispatch call on busy fares, none on calm fares`);
    const kinds = all(f).map((m) => m.kind);
    need(new Set(kinds).size === kinds.length, `${at}: the same kind of moment twice`);
    const s = spans(script, f);
    for (let i = 1; i < s.length; i++) need(s[i]!.from >= s[i - 1]!.to, `${at}: ${s[i - 1]!.what} and ${s[i]!.what} overlap`);
    // the map openings around a message are compared: no setback in its 20 s, and it must fit in the ride
    const message = f.withPassenger.find((m) => m.kind === "message");
    if (message) {
      need(!has(f, "setback"), `${at}: no setback on a fare with a message`);
      need(message.atS <= 20, `${at}: the message must come within 20 s of the fork, so that it resolves in the ride`);
      need(
        message.resolve === "line" || (message.resolve === "slow_stretch") === (message.valence === "threat"),
        `${at}: only a threat turns into a slow stretch, only a hope into a fast lane`,
      );
    }
  }

  const items = fares.flatMap(all);
  for (const [kind, n] of Object.entries(COUNTS)) {
    const found = items.filter((m) => m.kind === kind).length;
    need(found === n, `${kind}: ${n} in the shift, found ${found}`);
  }
  const messages = items.filter((m) => m.kind === "message");
  need(messages.filter((m) => m.valence === "threat").length === 3, "messages: 3 threatening and 3 hopeful");
  for (const m of messages)
    need(
      messages.filter((o) => o.pair === m.pair).length === 2 &&
        messages.some((o) => o.pair === m.pair && o.valence !== m.valence),
      `message pair ${m.pair}: used once as a threat and once as a hope`,
    );
  for (const v of ["threat", "hope"] as const)
    need(messages.filter((m) => m.valence === v && m.resolve !== "line").length === 1, `one ${v} comes true`);
  const busyOf = (v: string) => fares.filter((f) => f.type === "busy" && f.withPassenger.some((m) => m.kind === "message" && m.valence === v)).length; // prettier-ignore
  need(busyOf("threat") === busyOf("hope"), "threats and hopes are on as many busy fares");
  const setbacks = items.filter((m) => m.kind === "setback").map((m) => m.setback);
  need(setbacks.includes("jam") && setbacks.includes("flat"), "setbacks: one jam and one flat tire");
  const forgotten = items.filter((m) => m.kind === "forgotten_item").map((m) => m.item);
  need(new Set(forgotten).size === forgotten.length, "forgotten items: a different one each time");
  const ids = items.flatMap((m) => ("id" in m ? [m.id] : []));
  need(new Set(ids).size === ids.length, "every place, offer and small talk is used once");

  const airport = fares.filter((f) => f.airport);
  need(airport.length === 1, "exactly one airport fare");
  need(fares.filter((f) => f.type === "busy").length === 4, "4 busy fares and 6 calm fares");

  need(script.breaks.length === 4 && script.breaks.every((b, i) => b.break === i + 1), "breaks 1 to 4, in order");
  need(
    script.breaks.map((b) => b.afterFare).join() === "1,4,7,10",
    "breaks after fares 1, 4, 7 and 10 (the stops at the diner in src/city/plan.ts)",
  );
  for (const { item, breaks } of PER_BREAK) {
    const found = script.breaks.filter((b) => b.items.includes(item)).length;
    need(found === breaks, `${item}: at ${breaks} breaks, found ${found}`);
  }
  for (const b of script.breaks) {
    need(
      b.items.find((x) => x !== "robin_settings") === "seat" && b.items.at(-1) === "closing",
      `break ${b.break}: seat first, logbook and pinball last`,
    );
    const sorted = [...b.items].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
    need(sorted.join() === b.items.join() && new Set(b.items).size === b.items.length, `break ${b.break}: order of items`);
    need(b.items.includes("meal") !== b.items.includes("dish"), `break ${b.break}: a dish, or one on the house`);
  }
  const voucher = script.breaks.find((b) => b.items.includes("voucher"));
  if (voucher && airport[0]) need(voucher.afterFare < airport[0].fare, "the voucher comes before the airport fare");
  need(voucher?.break === 3 && airport[0]?.fare === 9 && airport[0].type === "busy", "the voucher at break 3, for fare 9 (busy)");

  need(script.channel.length === 3, "drivers' channel: 3 questions");
  need(new Set(script.channel.map((q) => q.question)).size === script.channel.length, "channel questions differ");
  need(new Set(script.channel.map((q) => q.fare)).size === script.channel.length, "at most one channel question per fare");
  need(
    script.channel.every((q) => fares.some((f) => f.fare === q.fare)),
    "channel questions belong to a fare",
  );
  need(script.end.join() === "tip_pool,harbor", "the shift ends with the tip pool, then the harbor");
  // Robin's times are checked against the rest of the script, once that is in order
  return bad.length > 0 ? bad : robinProblems(script);
}
