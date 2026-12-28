import { passengersOf, shortOfMoney } from "../data.ts";
import type { VoucherReply } from "../diner/break.ts";
import { COPY } from "../copy.ts";
import { momentOf, fareScript } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import { sideAt, type Prompts } from "./prompts.ts";
import type { MomentDeps } from "./types.ts";

/** Seconds between the fare and the voucher on the counter. */
const VOUCHER_AFTER = 1.2;

/**
 * A passenger who is a few tokens short and says why (v2 PRD §7, data/short-of-money.json): both answers are fine, both get a line of the same
 * length. And the airport voucher, paid at the airport's drop-off if it was kept.
 */
export function createMoney(d: MomentDeps, prompts: Prompts) {
  let met = 0;
  let pays: number | null | undefined;
  let reply: string | null = null;
  let voucher: VoucherReply | null = null;
  let voucherAt = Infinity;
  const system: ShiftSystem = {
    arrived(fare) {
      pays = undefined;
      reply = null;
      if (!momentOf(fare, "short_of_money")) return;
      pays = null;
      const full = d.config.tokensPerFare;
      const short = d.config.shortOfMoney;
      const acceptPosition = d.balance.sides.short[met++]!;
      const who = passengersOf(fare, "solo").passenger;
      const { id: reason, text } = shortOfMoney(fare, full - short);
      d.logger.log("short_offer", { fare, short, reason, acceptPosition });
      d.opportunities.encounter({ opportunityId: `short:${fare}`, kind: "short_of_money", context: { fare } });
      const accept = { id: "accept", label: COPY.short.accept };
      const insist = { id: "insist", label: COPY.short.insist(full) };
      prompts.ask({
        id: "short",
        who,
        text,
        options: acceptPosition === "left" ? [accept, insist] : [insist, accept],
        seconds: null,
        done(answer, position, latencyMs) {
          const choice = answer as "accept" | "insist";
          const tokensForgone = choice === "accept" ? short : 0;
          d.logger.log("short_choice", { fare, choice, tokensForgone, position: sideAt(position), latencyMs });
          reply = COPY.short.reply[choice];
          pays = full - tokensForgone;
        },
      });
    },
    pays: () => pays,
    delivered(fare) {
      const p = passengersOf(fare, "solo");
      if (reply) d.shift.say(p.passenger, [reply, ...p.dropoffLines]);
      if (fareScript(fare).airport && voucher === "keep") voucherAt = d.world.t + VOUCHER_AFTER;
    },
    step() {
      if (d.world.t < voucherAt) return;
      voucherAt = Infinity;
      d.shift.pay(d.config.voucherTokens, "voucher");
    },
  };
  return { system, voucher: (r: VoucherReply) => void (voucher = r) };
}
