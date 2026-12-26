import { createActions } from "./actions.ts";
import { createBackseat } from "./backseat.ts";
import { createChannel } from "./channel.ts";
import { createCutOff } from "./cutoff.ts";
import { createFuel } from "./fuel.ts";
import { createMoney } from "./money.ts";
import { createPrompts } from "./prompts.ts";
import { createRides } from "./rides.ts";
import { createRules } from "./rules.ts";
import { createSchedule } from "./schedule.ts";
import { createStranded } from "./stranded.ts";
import { createTalk } from "./talk.ts";
import type { MomentDeps } from "./types.ts";

/** Everything the script puts along the way, hung on to the shift. */
export function createMoments(d: MomentDeps) {
  const actions = createActions(d.world, () => ["to_pickup", "driving", "to_diner"].includes(d.shift.store.getState().stage));
  const backseat = createBackseat(d);
  const fuel = createFuel(d);
  const rules = createRules(d);
  const rides = createRides(d);
  const prompts = createPrompts(d.world, d.now);
  const schedule = createSchedule(d.world);
  createTalk(d, schedule, prompts);
  const channel = createChannel(d, schedule, prompts);
  const stranded = createStranded(d);
  const money = createMoney(d, prompts);
  const cutoff = createCutOff(d, schedule, prompts);
  // what is here at the curb comes before what is in the cab
  const [returnItem, tidy] = backseat.actions;
  actions.add(stranded.action, returnItem, fuel.action, tidy);
  d.shift.add(
    rides.system,
    stranded.system,
    money.system,
    cutoff.system,
    backseat.system,
    fuel.system,
    rules.system,
    channel.system,
    schedule.system,
    prompts.system,
    actions.system,
  );
  return { actions, backseat, channel, fuel, money, prompts, rides, rules };
}
export type Moments = ReturnType<typeof createMoments>;
