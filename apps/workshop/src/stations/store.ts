import type { Logger } from "@little-worlds/measurement";
import { HOOK_COUNT, TOOL_IDS, type StationSnapshot, type Tin, type ToolId } from "@little-worlds/schema";
import { createStore, type StoreApi } from "zustand/vanilla";
import { buildSnapshot } from "../snapshot/buildSnapshot.ts";
import type { ProjectDef, StepDef } from "../projects/projects.ts";
import { SANDING_SCRAP_SPOTS, HOOKS, SCRAP_SPOTS, scrapRestPoint } from "./layout.ts";
import { itemToolSpot, settleScrap, settleTool, usedToolSpot, type SettleScene } from "./settle.ts";
import { STROKE_LOG_MS, sandingScrapsAfter } from "../modules/sanding/strokes.ts";
import type { Cue } from "../ui/audio.ts";
import { cleanStart, homeHook, type Point, type ScrapPlace, type StationTraceState, type ToolLoc } from "./types.ts";

/** Where a dragged or keyboard-moved tool is put down. */
export type ToolTarget = { zone: "hook"; hook: number } | ({ zone: "bench" | "floor" | "toy" | "other" } & Point);
export type ScrapTarget = { zone: ScrapPlace } & Point;

/** The ridge piece (planning aids, station 3): on its sill shelf, put down somewhere, or fitted in the roof. */
export type RidgeLoc = { at: "sill" } | ({ at: "bench" | "floor" } & Point) | { at: "used" };
/** The step that needs the ridge piece (PRD §7.3: the roof). */
export const RIDGE_STEP = "fit_roof";
/** The scrap id the ridge piece uses in the settle rules (it lies on top like a scrap). */
const RIDGE_ID = -1;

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
  /** The tool of the last building step (its particles' look). */
  lastBuildTool: ToolId | null;
  /** Sanding module (PRD §7.2): the one-time cue has been shown (the toy is finished). */
  sandingCue: boolean;
  /** Sanding strokes made on this station's toy. */
  sandStrokes: number;
  /** Strength of the sanding cue (config `sandingGlow`, open question 3). */
  sandingGlow: "faint" | "strong";
  /** The ridge piece: only at station 3 with the planning aids module on (else null). */
  ridge: RidgeLoc | null;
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
  /** Sanding is possible now: module on, toy finished, not testing, not left. */
  canSand(): boolean;
  /** One sanding stroke over the finished toy (sanding block in hand). */
  sandStroke(): void;
  /** Puts the ridge piece down on the bench or the floor (taking it from the sill the first time). */
  moveRidge(target: { zone: "bench" | "floor" } & Point): void;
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
  /** The sanding module is on (PRD §7.2). Default off. */
  sanding?: boolean;
  /** Strength of its one-time cue (default "faint"). */
  sandingGlow?: "faint" | "strong";
  /** The ridge piece is on the sill and the roof needs it (planning aids, station 3; PRD §7.3). */
  ridge?: boolean;
  /** Called right after a building step completes, from the same handler (module events, M5). */
  onStepComplete?: (step: StepDef) => void;
  /**
   * Sound feedback (M7), from the handler of each action. Building gets its own cues; every
   * placement, tidying included, gets the one plain "drop" cue (PRD §5.7).
   */
  feedback?: (cue: Cue) => void;
  /**
   * Starts a scripted passive phase for the activity tracker (the test animation: the player
   * watches, so no input is needed to stay active). Returns the function that ends it.
   */
  watch?: () => () => void;
}

export function currentStep(s: Pick<StationView, "project" | "stepsDone">): StepDef | null {
  return s.project.steps[s.stepsDone] ?? null;
}

export function allStepsDone(s: Pick<StationView, "project" | "stepsDone">): boolean {
  return s.stepsDone >= s.project.steps.length;
}

/** The current step needs the ridge piece and it is still on its sill (the step badge and the piece say so). */
export function ridgeNeeded(s: Pick<StationView, "project" | "stepsDone" | "ridge">): boolean {
  return currentStep(s)?.id === RIDGE_STEP && s.ridge?.at === "sill";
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
    const cue = (c: Cue) => deps.feedback?.(c);
    let endWatch: (() => void) | null = null;
    const stopWatching = () => {
      endWatch?.();
      endWatch = null;
    };
    /** Sanding strokes not logged yet, when the last sanding_stroke was logged, strokes since the block was picked up. */
    let pendingStrokes = 0;
    let lastStrokeLog = -Infinity;
    let heldStrokes = 0;

    const flushStrokes = () => {
      if (pendingStrokes === 0) return;
      logger.log("sanding_stroke", { stationId, strokes: pendingStrokes });
      pendingStrokes = 0;
      lastStrokeLog = logger.now();
    };

    const completeStep = (step: StepDef) => {
      cue({ kind: "build", tool: step.tool });
      logger.log("step_complete", { stationId, step: step.id, toolId: step.tool });
      const patch: Partial<StationView> = {
        stepsDone: get().stepsDone + 1,
        buildTick: get().buildTick + 1,
        lastBuildTool: step.tool,
      };
      if (step.scraps) {
        const first = get().scrapsSpawned;
        const spots = SCRAP_SPOTS.slice(0, step.scraps);
        patch.scraps = [...get().scraps, ...spots.map((p, i) => ({ id: first + i, loc: { at: "bench" as const, ...p } }))];
        patch.scrapsSpawned = first + spots.length;
      }
      set(patch);
      if (step.scraps) logger.log("scrap_spawn", { stationId, count: step.scraps, source: "saw" });
      if (step.id === RIDGE_STEP && get().ridge) set({ ridge: { at: "used" } }); // fitted into the roof
      deps.onStepComplete?.(step);
      // the toy is finished: the sanding block's one-time cue, the same at every station (PRD §7.2)
      if (deps.sanding && allStepsDone(get()) && !get().sandingCue) {
        set({ sandingCue: true });
        logger.log("sanding_cue", { stationId });
      }
    };

    /** Spots where scraps are still to come (sawing steps not yet done): kept free of tools' grab areas. */
    const settleScene = (): SettleScene => {
      const s = get();
      const sawing = project.steps.slice(s.stepsDone).some((st) => st.scraps);
      // a ridge piece put down lies on top like a scrap: tools keep their grab areas off it
      const r = s.ridge;
      const ridge = r && (r.at === "bench" || r.at === "floor") ? [{ id: RIDGE_ID, loc: r }] : [];
      return { tools: s.tools, scraps: [...s.scraps, ...ridge], reserved: sawing ? SCRAP_SPOTS : [] };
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
      lastBuildTool: null,
      sandingCue: false,
      sandStrokes: 0,
      sandingGlow: deps.sandingGlow ?? "faint",
      ridge: deps.ridge ? { at: "sill" } : null,

      enter() {
        logger.log("station_enter", { stationId });
      },

      pickUp(tool) {
        if (locked()) return;
        logger.log("tool_pickup", { toolId: tool, stationId, from: get().tools[tool].at });
        if (tool === "sanding_block") heldStrokes = 0;
        if (!get().anyPickup) set({ anyPickup: true });
      },

      dropTool(tool, target) {
        if (get().left) return;
        // the right tool on the toy (with its tin open) is used: the step completes (or painting
        // starts) and the tool comes to rest on the bench beside the toy, never on it (PRD §5.2)
        const step = currentStep(get());
        // the sanding block let go on the toy after sanding it is a tool used on the toy too
        const sanded = tool === "sanding_block" && heldStrokes > 0;
        if (tool === "sanding_block") {
          flushStrokes(); // a sanding bout ends when the block is put down
          heldStrokes = 0;
        }
        if (sanded && target.zone === "toy") {
          const loc = usedToolSpot(tool, target as Point, settleScene());
          set({ tools: { ...get().tools, [tool]: loc } });
          logger.log("tool_drop", { toolId: tool, stationId, to: loc.at, homeHook: false });
          cue({ kind: "drop" });
          return;
        }
        const used =
          target.zone === "toy" &&
          !!step &&
          step.tool === tool &&
          !get().painting &&
          !(step.tin && !get().tins[step.tin]) &&
          !ridgeNeeded(get());
        const loc = used ? usedToolSpot(tool, target as Point, settleScene()) : place(tool, target);
        set({ tools: { ...get().tools, [tool]: loc } });
        logger.log("tool_drop", {
          toolId: tool,
          stationId,
          to: loc.at,
          homeHook: loc.at === "hook" && loc.hook === homeHook(tool),
        });
        if (!used) {
          cue({ kind: "drop" });
          return;
        }
        if (step.paint) {
          set({ painting: true });
          cue({ kind: "paint" });
        } else completeStep(step);
      },

      restItemTool(tool) {
        if (get().left) return;
        const loc = itemToolSpot(tool, settleScene());
        set({ tools: { ...get().tools, [tool]: loc } });
        logger.log("tool_drop", { toolId: tool, stationId, to: loc.at, homeHook: false });
        // a step of a requested item: a voluntary, measured behavior, so plain like any drop (PRD §5.7)
        cue({ kind: "drop" });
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
        cue({ kind: "drop" }); // opening and closing sound the same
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
        if (target.zone === "bin")
          logger.log("scrap_clear", { stationId, count: 1, method: "drag", sanding: scrap.source === "sanding" ? 1 : 0 });
        cue({ kind: "drop" });
      },

      sweep(ids) {
        if (locked()) return;
        const wanted = new Set(ids);
        const hit = get().scraps.filter((s) => wanted.has(s.id) && s.loc.at !== "bin");
        if (hit.length === 0) return;
        const binLoc = { at: "bin" as const, ...scrapRestPoint("bin", { x: 0, y: 0 }) };
        const hitIds = new Set(hit.map((s) => s.id));
        set({ scraps: get().scraps.map((s) => (hitIds.has(s.id) ? { ...s, loc: binLoc } : s)) });
        const sanding = hit.filter((s) => s.source === "sanding").length;
        logger.log("scrap_clear", { stationId, count: hit.length, method: "sweep", sanding });
        cue({ kind: "drop" });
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
        } else cue({ kind: "paint" });
      },

      canSand() {
        const s = get();
        return !!deps.sanding && allStepsDone(s) && !s.left && !s.testing;
      },

      sandStroke() {
        if (!get().canSand()) return;
        const strokes = get().sandStrokes + 1;
        heldStrokes++;
        pendingStrokes++;
        set({ sandStrokes: strokes });
        if (logger.now() - lastStrokeLog >= STROKE_LOG_MS) flushStrokes();
        // sanding leaves scraps (PRD §7.2): a few at fixed spots beside the toy, until the surface saturates
        const add = sandingScrapsAfter(strokes) - sandingScrapsAfter(strokes - 1);
        if (add > 0) {
          const from = sandingScrapsAfter(strokes - 1);
          let scraps = get().scraps;
          let spawned = get().scrapsSpawned;
          for (let i = 0; i < add; i++) {
            const wanted = SANDING_SCRAP_SPOTS[from + i]!;
            const loc = settleScrap(spawned, "bench", wanted, { ...settleScene(), scraps });
            scraps = [...scraps, { id: spawned, loc, source: "sanding" as const }];
            spawned++;
          }
          set({ scraps, scrapsSpawned: spawned });
          logger.log("scrap_spawn", { stationId, count: add, source: "sanding" });
        }
      },

      moveRidge(target) {
        const r = get().ridge;
        if (locked() || !r || r.at === "used" || stationId !== 3) return;
        const loc = settleScrap(RIDGE_ID, target.zone, target, settleScene());
        set({ ridge: { at: loc.at as "bench" | "floor", x: loc.x, y: loc.y } });
        logger.log("ridge_move", { stationId, from: r.at, to: loc.at as "bench" | "floor" });
        cue({ kind: "drop" });
      },

      pressTest() {
        const s = get();
        if (locked() || !allStepsDone(s) || s.testPressedAt !== null) return;
        flushStrokes();
        const now = logger.now();
        set({ testPressedAt: now, testing: true });
        endWatch = deps.watch?.() ?? null; // the test animation is watched
        logger.log("test_pressed", { stationId });
        cue({ kind: "test" });
        deps.logSnapshot(buildSnapshot(get(), project, "test", now));
      },

      testFinished() {
        stopWatching();
        if (get().testing) set({ testing: false });
      },

      leave() {
        const s = get();
        if (s.left || s.testing || s.testPressedAt === null) return false;
        flushStrokes();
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
