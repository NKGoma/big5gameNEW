import type { ShiftSystem } from "../shift/shift.ts";
import type { World } from "../sim/world.ts";

/** Runs the script's `atS`: seconds of city time after the route is chosen, with the passenger in the cab. */
export function createSchedule(world: World) {
  type Plan = (fare: number) => readonly { atS: number; run: () => void }[];
  const plans: Plan[] = [];
  let due: { at: number; run: () => void }[] = [];
  return {
    plan: (p: Plan) => void plans.push(p),
    /** Something `seconds` from now, as long as this ride goes on. */
    after: (seconds: number, run: () => void) => void due.push({ at: world.t + seconds, run }),
    /** City time of the next thing in this ride; Infinity: nothing more. */
    next: () => Math.min(...due.map((x) => x.at)),
    system: {
      chosen(fare) {
        due = plans.flatMap((p) => p(fare)).map(({ atS, run }) => ({ at: world.t + atS, run }));
      },
      arrived() {
        due = [];
      },
      step() {
        if (due.length === 0) return;
        const ready = due.filter((x) => world.t >= x.at).sort((a, b) => a.at - b.at);
        if (ready.length === 0) return;
        due = due.filter((x) => !ready.includes(x));
        for (const x of ready) x.run();
      },
    } satisfies ShiftSystem,
  };
}
export type Schedule = ReturnType<typeof createSchedule>;
