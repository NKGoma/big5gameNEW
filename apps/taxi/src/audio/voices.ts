import { voiceSeconds } from "../data.ts";
import type { Game } from "../game.ts";
import type { GameAudio } from "./audio.ts";

/**
 * Who is heard when: dispatch first, then the drivers' channel while it is on and the player is in the
 * cab; and the murmur of people nearby. Follows the game's state; nothing is logged here.
 */
export function createVoices(audio: Pick<GameAudio, "voice" | "channel" | "crowd">, timeScale: number) {
  let game: Game | null = null;
  let dispatchUntil = -1;
  let heard = ""; // the channel's line that is playing
  return {
    attach: (g: Game) => (game = g),
    /** Dispatch or Robin says a line; null: whoever speaks stops. */
    dispatch(id: string | null) {
      if (!game) return;
      dispatchUntil = game.world.t + (id === null ? 0 : voiceSeconds(id) * timeScale);
      heard = "";
      audio.voice(id);
    },
    /** Every frame. `counter`: the player sits at the diner's busy counter. `atHarbor`: among the other drivers. */
    frame(seat: "counter" | "booth" | null, atHarbor = false) {
      if (!game) return;
      const { on, line } = game.moments.channel.store.getState();
      const { stage, group } = game.shift.store.getState();
      const inCab = game.inCab();
      const t = game.world.t;
      audio.channel(on && inCab);
      const now = on && inCab && line && t >= dispatchUntil ? line.id : "";
      if (now !== heard) {
        if (now) audio.voice(now, (t - line!.from) / timeScale);
        else if (heard) audio.voice(null);
        heard = now;
      }
      const riding = group === "group" && ["driving", "paying"].includes(stage);
      audio.crowd(atHarbor ? 0.55 : seat === "counter" ? 1 : seat === "booth" ? 0.12 : riding ? 0.6 : 0);
    },
  };
}
