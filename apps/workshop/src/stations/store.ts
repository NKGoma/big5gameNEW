import type { Logger } from "@little-worlds/measurement";
import { HOOK_COUNT, TOOL_IDS, type StationSnapshot, type Tin, type ToolId } from "@little-worlds/schema";
import { createStore, type StoreApi } from "zustand/vanilla";
import { buildSnapshot } from "../snapshot/buildSnapshot.ts";
import type { ProjectDef, StepDef } from "../projects/projects.ts";
import { HOOKS, SCRAP_SPOTS, scrapRestPoint } from "./layout.ts";
import { itemToolSpot, settleScrap, settleTool, usedToolSpot, type SettleScene } from "./settle.ts";
import { cleanStart, homeHook, type Point, type ScrapPlace, type StationTraceState, type ToolLoc } from "./types.ts";

/** Where a dragged or keyboard-moved tool is put down. */
export type ToolTarget = { zone: "hook"; hook: number } | ({ zone: "bench" | "floor" | "toy" | "other" } & Point);
export type ScrapTarget = { zone: ScrapPlace } & Point;

export interface StationView extends StationTraceState {
  project: ProjectDef;
  /** Number of building steps done (the current step is steps[stepsDone]). */
  stepsDone: number;
  /** Chosen color per paintable part. */
  paint: Record<string, string | null>;
  /** The paint picker is open (brush on the toy, paint step current). */
  painting: boolean;
  /** The Test animation is playing. */
  testing: boolean;
  /** Next project was pressed: the station no longer changes. */
  left: boolean;
  /** Some tool has been picked up (ends the soft pulse on the first tool at station 1). */
  anyPickup: boolean;
  /** Increments on every completed step (drives the building animation). */
  buildTick: number;
}

export interface StationActions {
  /** station_enter. Called once, from the handler that opens the station. */
  enter(): void;
  pickUp(tool: ToolId): void;
  dropTool(tool: ToolId, target: ToolTarget): void;
  /** A tool used on a requested item: it comes to rest on the bench (logged as a drop there). */
  restItemTool(tool: ToolId): void;
  /** A cancelled drag: the tool goes back where it was (logged as a drop there). */
  returnTool(tool: ToolId): void;
  toggleTin(tin: Tin): void;
  moveScrap(id: number, target: ScrapTarget): void;
  /** Sweep gesture: these scraps go into the bin. */
  sweep(ids: readonly number[]): void;
  choosePaint(part: string, color: string): void;
  pressTest(): void;
  testFinished(): void;
  /** Next project: the leave snapshot and station_leave, exactly once. Returns true the first time. */
  leave(): boolean;
  /** Station 3 only, when the festival starts (PRD §8.1): the "end" snapshot, once, after leaving. */
  endSnapshot(): boolean;
}

export type StationState = StationView & StationActions;
export type StationStore = StoreApi<StationState>;

export interface StationDeps {
  logger: Logger;
  logSnapshot: (s: StationSnapshot) => boolean;
}

export function currentStep(s: Pick<StationView, "project" | "stepsDone">): StepDef | null {
  return s.project.steps[s.stepsDone] ?? null;
}

export function allStepsDone(s: Pick<StationView, "project" | "stepsDone">): boolean {
  return s.stepsDone >= s.project.steps.length;
}

/** The free hook nearest to `wanted` (by position on the wall), ignoring `moving` itself. */
export function nearestFreeHook(tools: Record<ToolId, ToolLoc>, wanted: number, moving: ToolId): number {
  const taken = new Set(
    TOOL_IDS.filter((t) => t !== moving).flatMap((t) => (tools[t].at === "hook" ? [(tools[t] as { hook: number }).hook] : [])),
  );
  let best = -1;
  for (let h = 0; h < HOOK_COUNT; h++) {
    if (taken.has(h)) continue;
    if (best < 0 || Math.abs(h - wanted) < Math.abs(best - wanted)) best = h;
  }
  return best;
}

/**
 * One station's state and every action on it. Each action logs exactly what happened, in the
 * handler that caused it (never in a React effect). The store never computes scores: the
 * snapshot is raw counts, built by a pure function.
 */
export function createStationStore(project: ProjectDef, deps: StationDeps): StationStore {
  const { logger } = deps;
  const stationId = project.stationId;

  return createStore<StationState>()((set, get) => {
    const locked = () => get().left || get().testing;

    const completeStep = (step: StepDef) => {
      logger.log("step_complete", { stationId, step: step.id, toolId: step.tool });
      const patch: Partial<StationView> = { stepsDone: get().stepsDone + 1, buildTick: get().buildTick + 1 };
      if (step.scraps) {
        const first = get().scrapsSpawned;
        const spots = SCRAP_SPOTS.slice(0, step.scraps);
        patch.scraps = [...get().scraps, ...spots.map((p, i) => ({ id: first + i, loc: { at: "bench" as const, ...p } }))];
        patch.scrapsSpawned = first + spots.length;
      }
      set(patch);
      if (step.scraps) logger.log("scrap_spawn", { stationId, count: step.scraps });
    };

    /** Spots where scraps are still to come (sawing steps not yet done): kept free of tools' grab areas. */
    const settleScene = (): SettleScene => {
      const s = get();
      const sawing = project.steps.slice(s.stepsDone).some((st) => st.scraps);
      return { tools: s.tools, scraps: s.scraps, reserved: sawing ? SCRAP_SPOTS : [] };
    };

    const place = (tool: ToolId, target: ToolTarget): ToolLoc =>
      target.zone === "hook"
        ? { at: "hook", hook: nearestFreeHook(get().tools, target.hook, tool) }
        : settleTool(tool, target.zone, target, settleScene());

    return {
      ...cleanStart(stationId),
      project,
      stepsDone: 0,
      paint: Object.fromEntries(project.paintParts.map((p) => [p.id, null])),
      painting: false,
      testing: false,
      left: false,
      anyPickup: false,
      buildTick: 0,

      enter() {
        logger.log("station_enter", { stationId });
      },

      pickUp(tool) {
        if (locked()) return;
        logger.log("tool_pickup", { toolId: tool, stationId, from: get().tools[tool].at });
        if (!get().anyPickup) set({ anyPickup: true });
      },

      dropTool(tool, target) {
        if (get().left) return;
        // the right tool on the toy (with its tin open) is used: the step completes (or painting
        // starts) and the tool comes to rest on the bench beside the toy, never on it (PRD §5.2)
        const step = currentStep(get());
        const used =
          target.zone === "toy" && !!step && step.tool === tool && !get().painting && !(step.tin && !get().tins[step.tin]);
        const loc = used ? usedToolSpot(tool, target as Point, settleScene()) : place(tool, target);
        set({ tools: { ...get().tools, [tool]: loc } });
        logger.log("tool_drop", {
          toolId: tool,
          stationId,
          to: loc.at,
          homeHook: loc.at === "hook" && loc.hook === homeHook(tool),
        });
        if (!used) return;
        if (step.paint) set({ painting: true });
        else completeStep(step);
      },

      restItemTool(tool) {
        if (get().left) return;
        const loc = itemToolSpot(tool, settleScene());
        set({ tools: { ...get().tools, [tool]: loc } });
        logger.log("tool_drop", { toolId: tool, stationId, to: loc.at, homeHook: false });
      },

      returnTool(tool) {
        const loc = get().tools[tool];
        get().dropTool(tool, loc.at === "hook" ? { zone: "hook", hook: loc.hook } : { zone: loc.at, x: loc.x, y: loc.y });
      },

      toggleTin(tin) {
        if (locked()) return;
        const open = !get().tins[tin];
        set({ tins: { ...get().tins, [tin]: open } });
        logger.log("tin_toggle", { tin, stationId, open });
      },

      moveScrap(id, target) {
        if (locked()) return;
        const scrap = get().scraps.find((s) => s.id === id);
        if (!scrap || scrap.loc.at === "bin") return;
        const loc =
          target.zone === "bin"
            ? { at: "bin" as const, ...scrapRestPoint("bin", target) }
            : settleScrap(id, target.zone, target, settleScene());
        set({ scraps: get().scraps.map((s) => (s.id === id ? { ...s, loc } : s)) });
        if (target.zone === "bin") logger.log("scrap_clear", { stationId, count: 1, method: "drag" });
      },

      sweep(ids) {
        if (locked()) return;
        const wanted = new Set(ids);
        const hit = get().scraps.filter((s) => wanted.has(s.id) && s.loc.at !== "bin");
        if (hit.length === 0) return;
        const binLoc = { at: "bin" as const, ...scrapRestPoint("bin", { x: 0, y: 0 }) };
        const hitIds = new Set(hit.map((s) => s.id));
        set({ scraps: get().scraps.map((s) => (hitIds.has(s.id) ? { ...s, loc: binLoc } : s)) });
        logger.log("scrap_clear", { stationId, count: hit.length, method: "sweep" });
      },

      choosePaint(part, color) {
        if (locked() || !get().painting) return;
        if (!(part in get().paint) || !project.colors.some((c) => c.id === color)) return;
        const paint = { ...get().paint, [part]: color };
        set({ paint });
        logger.log("paint_choice", { stationId, part, color });
        if (Object.values(paint).every((c) => c !== null)) {
          const step = currentStep(get());
          set({ painting: false });
          if (step?.paint) completeStep(step);
        }
      },

      pressTest() {
        const s = get();
        if (locked() || !allStepsDone(s) || s.testPressedAt !== null) return;
        const now = logger.now();
        set({ testPressedAt: now, testing: true });
        logger.log("test_pressed", { stationId });
        deps.logSnapshot(buildSnapshot(get(), project, "test", now));
      },

      testFinished() {
        if (get().testing) set({ testing: false });
      },

      leave() {
        const s = get();
        if (s.left || s.testing || s.testPressedAt === null) return false;
        set({ left: true });
        deps.logSnapshot(buildSnapshot(get(), project, "leave", logger.now()));
        logger.log("station_leave", { stationId });
        return true;
      },

      endSnapshot() {
        if (!get().left) return false;
        return deps.logSnapshot(buildSnapshot(get(), project, "end", logger.now()));
      },
    };
  });
}

export function toolHookPoint(hook: number): Point {
  return HOOKS[hook] ?? { x: 0, y: 0 };
}
