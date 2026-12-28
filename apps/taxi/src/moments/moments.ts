import { createActions } from "./actions.ts";
import { createBackseat } from "./backseat.ts";
import { createChannel } from "./channel.ts";
import { createCutOff } from "./cutoff.ts";
import { createFuel } from "./fuel.ts";
import { createMessages } from "./messages.ts";
import { createMoney } from "./money.ts";
import { createPathLog } from "./path.ts";
import { createPrompts } from "./prompts.ts";
import { createRides } from "./rides.ts";
import { createRules } from "./rules.ts";
import { createSchedule } from "./schedule.ts";
import { createSetbacks } from "./setbacks.ts";
import { createStranded } from "./stranded.ts";
import { createTalk } from "./talk.ts";
import { createPace } from "../robin/pace.ts";
import { createRobin, type Robin } from "../robin/robin.ts";
import type { MomentDeps } from "./types.ts";

/** Everything the script puts along the way, hung on to the shift. */
export function createMoments(d: MomentDeps) {
  const actions = createActions(
    d.world,
    () => ["to_pickup", "driving", "to_diner"].includes(d.shift.store.getState().stage),
    (id) => (id === "tidy" || id === "refuel") && d.sounds.work(id),
  );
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
  const setbacks = createSetbacks(d, schedule);
  const messages = createMessages(d, schedule, setbacks, () => robin.lastOn());
  const pace = createPace({ ...d, schedule, prompts, setbacks, cutoff, backseat, stranded, fuel, messages });
  const robin: Robin = createRobin(d, pace);
  // what is here at the curb comes before what is in the cab
  actions.add(stranded.action, fuel.action, backseat.tidy);
  d.shift.add(
    rides.system,
    stranded.system,
    money.system,
    cutoff.system,
    messages.system,
    setbacks.system,
    createPathLog(d).system,
    backseat.system,
    fuel.system,
    rules.system,
    channel.system,
    schedule.system,
    prompts.system,
    actions.system,
    // last: they look at what the others have just done
    pace.system,
    robin.system,
  );
  return { actions, backseat, channel, fuel, messages, money, pace, setbacks, prompts, rides, robin, rules };
}
export type Moments = ReturnType<typeof createMoments>;
