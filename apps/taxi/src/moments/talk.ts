import { SMALLTALK, passengersOf } from "../data.ts";
import { momentOf } from "../script/script.ts";
import { sideAt, type Prompts } from "./prompts.ts";
import type { Schedule } from "./schedule.ts";
import type { MomentDeps } from "./types.ts";

/** The passenger says something; two equally friendly answers (v2 PRD §9). Nothing depends on them. */
export function createTalk(d: MomentDeps, schedule: Schedule, prompts: Prompts) {
  let met = 0;
  schedule.plan((fare) => {
    const m = momentOf(fare, "small_talk");
    if (!m) return [];
    const t = SMALLTALK.talks.find((x) => x.id === m.id)!;
    const who = passengersOf(fare, "solo").passenger;
    return [
      {
        atS: m.atS,
        run() {
          const askPosition = d.balance.sides.talk[met++]!;
          d.logger.log("smalltalk_offer", { fare, id: t.id, askPosition });
          d.opportunities.encounter({ opportunityId: `small_talk:${fare}`, kind: "small_talk", context: { fare, id: t.id } });
          const ask = { id: "askBack", label: t.askBack.text };
          const close = { id: "close", label: t.close.text };
          prompts.ask({
            id: t.id,
            who,
            text: t.line,
            options: askPosition === "left" ? [ask, close] : [close, ask],
            seconds: d.config.promptMs / 1000,
            done(answer, position, latencyMs) {
              const choice = answer === null ? "none" : (answer as "askBack" | "close");
              d.logger.log("smalltalk_choice", {
                fare,
                id: t.id,
                choice,
                position: answer === null ? null : sideAt(position),
                latencyMs: answer === null ? null : latencyMs,
              });
              if (choice !== "none") d.shift.say(who, [t[choice].reply]);
            },
          });
        },
      },
    ];
  });
}
