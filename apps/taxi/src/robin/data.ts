import { RobinFileSchema, type RobinTask } from "@little-worlds/schema";
import raw from "../../data/robin.json";

/** Robin's texts (all TO VERIFY), checked at start. */
export const ROBIN = RobinFileSchema.parse(raw);
export const TASKS: readonly RobinTask[] = [...ROBIN.events, ...ROBIN.lastFare];
export function robinTask(id: string): RobinTask {
  const t = TASKS.find((x) => x.id === id);
  if (!t) throw new Error(`no ${id} in data/robin.json`);
  return t;
}
/** The voice files of a task: Robin asks, or says that it is done. */
export const askVoice = (id: string) => `robin_${id}_ask`;
export const doneVoice = (id: string) => `robin_${id}_done`;
export const INSTALL_VOICE = "robin_install";
