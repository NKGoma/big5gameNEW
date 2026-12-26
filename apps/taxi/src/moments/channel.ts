import { createStore } from "zustand/vanilla";
import { CHANNEL, voiceSeconds } from "../data.ts";
import { SCRIPT } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import type { Prompts } from "./prompts.ts";
import type { Schedule } from "./schedule.ts";
import type { MomentDeps } from "./types.ts";

export interface ChannelState {
  on: boolean;
  /** What a driver is saying; shown and heard only while the channel is on. */
  line: { id: string; who: string; text: string; /** City time when it began. */ from: number } | null;
}

/** The chatter as one long loop: when each line begins. */
const LOOP = (() => {
  let at = 2;
  const lines = CHANNEL.chatter.map((c) => {
    const from = at;
    at += voiceSeconds(c.id) + CHANNEL.gapS;
    return { ...c, from, to: from + voiceSeconds(c.id) };
  });
  return { lines, length: at };
})();

/**
 * The drivers' channel (v2 PRD §9): on top of the radio, never instead of a station. The drivers talk
 * on whether anybody listens or not, and three times one of them asks something.
 */
export function createChannel(d: MomentDeps, schedule: Schedule, prompts: Prompts) {
  const store = createStore<ChannelState>()(() => ({ on: false, line: null }));
  let busyUntil = -1; // a question or its answer is on
  let asked: string | null = null;
  const say = (id: string, who: string, text: string) => {
    busyUntil = d.world.t + voiceSeconds(id) + 1;
    store.setState({ line: { id, who, text, from: d.world.t } });
  };
  schedule.plan((fare) =>
    SCRIPT.channel
      .filter((c) => c.fare === fare)
      .map((c) => ({
        atS: c.atS,
        run() {
          const q = CHANNEL.questions.find((x) => x.id === c.question)!;
          const listening = store.getState().on;
          d.logger.log("cb_question", { fare, question: q.id, listening });
          say(q.id, q.who, q.text);
          if (!listening) return;
          d.opportunities.encounter({
            opportunityId: `channel_question:${q.id}`,
            kind: "channel_question",
            context: { fare, question: q.id },
          });
          asked = q.id;
          prompts.ask({
            id: q.id,
            who: q.who,
            text: q.text,
            options: q.replies.map((label, i) => ({ id: `${q.id}:${i}`, label })),
            seconds: d.config.promptMs / 1000,
            done(answer, position, latencyMs) {
              asked = null;
              d.logger.log("cb_reply", {
                fare,
                question: q.id,
                reply: answer === null ? null : position,
                latencyMs: answer === null ? null : latencyMs,
              });
              if (answer !== null) say(`${q.id}_answer`, q.who, q.answer);
            },
          });
        },
      })),
  );
  const system: ShiftSystem = {
    arrived() {
      if (asked) prompts.drop(asked);
    },
    step() {
      const { t, tick } = d.world;
      if (tick % 12 !== 0 || t < busyUntil) return;
      const s = t % LOOP.length;
      const now = LOOP.lines.find((l) => s >= l.from && s < l.to) ?? null;
      if (now?.id !== store.getState().line?.id)
        store.setState({ line: now && { id: now.id, who: now.who, text: now.text, from: t - (s - now.from) } });
    },
  };
  return {
    store,
    system,
    toggle(source: "key" | "click") {
      const on = !store.getState().on;
      store.setState({ on });
      d.logger.log("cb_toggle", { on, source });
      if (!on && asked) prompts.drop(asked);
    },
  };
}
export type Channel = ReturnType<typeof createChannel>;
