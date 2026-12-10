import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type ClientRect,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { HOOK_COUNT, TINS, TOOL_IDS, type ToolId } from "@little-worlds/schema";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import { PropsBin, ScrapPiece, TinOnShelf } from "./props.tsx";
import { BinArt, RidgeArt, ScrapArt } from "../art/PropArt.tsx";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { ToolArt } from "../art/ToolArt.tsx";
import { ToyArt } from "../art/ToyArt.tsx";
import { TOOL_LABELS, tinLabel } from "../projects/projects.ts";
import { FrozenContext, useTestId } from "./frozen.ts";
import { StepBadge } from "./StepBadge.tsx";
import { RequestShelf, toolOnItem, useOpenItems } from "../modules/commitments/RequestShelf.tsx";
import { REQUESTS, type RequestDef } from "../modules/commitments/requests.ts";
import { useCommitments, type CommitmentStore } from "../modules/commitments/store.ts";
import { KeyboardSanding } from "../modules/sanding/KeyboardSanding.tsx";
import { StrokeCounter, smoothness } from "../modules/sanding/strokes.ts";
import { TrainIcon } from "../modules/trainset/TrainSetView.tsx";
import { TRAINSET_ARRIVAL_TEXT, noTrainSet, useTrainSet } from "../modules/trainset/store.ts";
import { PLANNING_STATION, usePlanning } from "../modules/planning/store.ts";
import { PLANNING_AIDS } from "@little-worlds/schema";
import { DRAG_PROFILE } from "./interaction.ts";
import {
  BENCH,
  BIN,
  FLOOR,
  HOOKS,
  PEGBOARD,
  TOY,
  WINDOW,
  SHELF,
  CUBBY,
  RIDGE_SILL,
  fallZone,
  keyboardSpot,
  toolIndex,
  type Rect,
} from "./layout.ts";
import { allStepsDone, currentStep, ridgeNeeded, type RidgeLoc, type StationStore, type ToolTarget } from "./store.ts";
import type { Point, ScrapPlace, ToolLoc } from "./types.ts";

/** Length of the Test animation (PRD §5.6: about 6–8 s); shorter with reduced motion. */
export const TEST_ANIMATION_MS = 6500;
export const TEST_ANIMATION_REDUCED_MS = 2500;

type DragItem = { kind: "tool"; tool: ToolId } | { kind: "scrap"; id: number } | { kind: "ridge" };
type Zone = "toy" | "pegboard" | "bin" | "bench" | "floor" | "scene";
/** When zones overlap, the smaller, more specific one wins. */
const ZONE_PRIORITY: readonly Zone[] = ["toy", "pegboard", "bin", "bench", "floor", "scene"];

/** Requested items on the request shelf come first: they are the smallest zones. */
const isItemZone = (id: string | number) => String(id).startsWith("item:");
const priority = (id: string | number) => (isItemZone(id) ? -1 : ZONE_PRIORITY.indexOf(id as Zone));

/**
 * How much of a requested item's drop area a held tool must cover to count as let go on it.
 * People aim with the tool's working end (the saw's blade, the hammer's head), not with the spot
 * under their grip, and the items are small: the pointer alone missed them for real players.
 */
export const ITEM_COVER_SHARE = 0.25;

function overlapArea(a: ClientRect, b: ClientRect): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * The zone under the pointer, the smallest first. A held tool whose body covers enough of a
 * requested item (ITEM_COVER_SHARE of its drop area) counts as over that item, unless the pointer
 * is over the item itself or the toy (the toy is far from the shelf; it always wins under the pointer).
 */
export const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args).sort((a, b) => priority(a.id) - priority(b.id));
  const first = hits[0]?.id;
  if (first !== undefined && (isItemZone(first) || first === "toy")) return hits;
  if ((args.active.data.current as DragItem | undefined)?.kind !== "tool") return hits;
  let best: { id: string | number; share: number } | null = null;
  for (const c of args.droppableContainers) {
    if (!isItemZone(c.id) || c.disabled) continue;
    const rect = args.droppableRects.get(c.id);
    if (!rect || rect.width * rect.height === 0) continue;
    const share = overlapArea(args.collisionRect, rect) / (rect.width * rect.height);
    if (share >= ITEM_COVER_SHARE && (!best || share > best.share)) best = { id: c.id, share };
  }
  return best
    ? [{ id: best.id, data: { droppableContainer: args.droppableContainers.find((c) => c.id === best.id) } }, ...hits]
    : hits;
};

const rectStyle = (r: Rect): CSSProperties => ({ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` });

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** The hook nearest to a point on the pegboard (the store then picks the nearest free one). */
function hookAt(p: Point): number {
  let best = 0;
  for (let i = 1; i < HOOK_COUNT; i++) if (Math.abs(HOOKS[i]!.x - p.x) < Math.abs(HOOKS[best]!.x - p.x)) best = i;
  return best;
}

/** The label of the button that leaves a station (always enabled after the test, PRD §5.6). */
export const NEXT_PROJECT_LABEL = "Next project";

export function StationScreen({
  store,
  onNext,
  nextLabel = NEXT_PROJECT_LABEL,
  blocked = false,
}: {
  store: StationStore;
  onNext: () => void;
  nextLabel?: string;
  /** A dialog is open over the station: the station cannot be used meanwhile. */
  blocked?: boolean;
}) {
  const s = useStore(store);
  const done = allStepsDone(s);
  const trainset = useTrainSet();
  const trainArrived = useStore(trainset ?? noTrainSet(), (t) => t.arrived);
  const planning = usePlanning();

  const startTest = () => {
    if (!done || s.testPressedAt !== null) return;
    store.getState().pressTest();
    window.setTimeout(
      () => store.getState().testFinished(),
      prefersReducedMotion() ? TEST_ANIMATION_REDUCED_MS : TEST_ANIMATION_MS,
    );
  };

  return (
    <main
      className="workshop"
      data-testid="station"
      data-station={s.stationId}
      {...(blocked ? { inert: "", "aria-hidden": true } : {})}
    >
      <header className="workshop-bar">
        {planning &&
          s.stationId === PLANNING_STATION &&
          !s.testing &&
          !s.left &&
          // the planning aids (PRD §7.3): two plain, identical buttons, in alphabetical order
          PLANNING_AIDS.map((aid) => (
            <button
              key={aid}
              type="button"
              className="btn aid-open"
              data-testid={`aid-open-${aid}`}
              onClick={() => planning.getState().openAid(aid, s.stationId)}
            >
              {aid === "blueprint" ? "Blueprint" : "Checklist"}
            </button>
          ))}
        {trainset && trainArrived && !s.testing && !s.left && (
          <button
            type="button"
            className="btn trainset-open"
            data-testid="trainset-open"
            onClick={() => trainset.getState().enter(s.stationId)}
          >
            <TrainIcon />
            Train set
          </button>
        )}
        {trainset && trainArrived && s.stationId === 2 && (
          // the delivery (PRD §7.4), announced once at station 2; it fades by itself
          <p className="trainset-arrival" role="status" data-testid="trainset-arrival">
            {TRAINSET_ARRIVAL_TEXT}
          </p>
        )}
        <span className="workshop-bar-spacer" />
        <SoundToggle />
        {done && s.testPressedAt === null && (
          <button type="button" className="btn btn--primary" onClick={startTest} data-testid="test">
            {s.project.testLabel}
          </button>
        )}
        {s.testPressedAt !== null && !s.testing && (
          <button type="button" className="btn btn--primary" onClick={onNext} data-testid="next-project">
            {nextLabel}
          </button>
        )}
      </header>
      <StationScene store={store} />
      {s.testing && <TestScene store={store} />}
    </main>
  );
}

/**
 * One station's scene: the tool wall, shelf, tins, bench, toy, floor and bin, with drag and drop
 * and the keyboard menu. `frozen`: shown but not playable (the walk between stations).
 */
export function StationScene({ store, frozen = false }: { store: StationStore; frozen?: boolean }) {
  return (
    <FrozenContext.Provider value={frozen}>
      {frozen ? (
        <div className="scene-frozen" aria-hidden="true" {...{ inert: "" }}>
          <LiveScene store={store} />
        </div>
      ) : (
        <LiveScene store={store} />
      )}
    </FrozenContext.Provider>
  );
}

function LiveScene({ store }: { store: StationStore }) {
  const s = useStore(store);
  const tid = useTestId();
  const commitments = useCommitments();
  const sceneRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const [menu, setMenu] = useState<DragItem | null>(null);
  /** The keyboard sanding mode is on (the sanding block is held over the toy). */
  const [kbSanding, setKbSanding] = useState(false);
  const strokes = useRef<StrokeCounter | null>(null);
  const frozen = useContext(FrozenContext);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_PROFILE.activationDistance } }));
  const step = currentStep(s);

  const toScene = (clientX: number, clientY: number): Point => {
    const r = sceneRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 };
  };

  const onDragStart = (e: DragStartEvent) => {
    const item = e.active.data.current as DragItem;
    setMenu(null);
    setDragging(item);
    if (item.kind === "tool") store.getState().pickUp(item.tool);
    strokes.current = item.kind === "tool" && item.tool === "sanding_block" ? new StrokeCounter(TOY) : null;
  };

  /** Sanding (PRD §7.2): the sanding block moved back and forth over the finished toy. */
  const onDragMove = (e: DragMoveEvent) => {
    if (!strokes.current || !store.getState().canSand()) return;
    const start = e.activatorEvent as PointerEvent;
    if (strokes.current.feed(toScene(start.clientX + e.delta.x, start.clientY + e.delta.y))) store.getState().sandStroke();
  };

  const onDragEnd = (e: DragEndEvent) => {
    const item = e.active.data.current as DragItem;
    setDragging(null);
    strokes.current = null;
    const start = e.activatorEvent as PointerEvent;
    const p = toScene(start.clientX + e.delta.x, start.clientY + e.delta.y);
    const zone = (e.over?.id ?? null) as Zone | null;
    const st = store.getState();
    const request = REQUESTS.find((r) => `item:${r.id}` === e.over?.id);
    if (request) {
      // a tool on a requested item makes its next step, else it falls like any drop on the wall
      if (item.kind === "tool") toolOnItem(st, commitments, item.tool, request, { zone: fallZone(p), ...p });
      return;
    }
    if (item.kind === "ridge") {
      if (zone === null) return;
      const to =
        zone === "bench" || zone === "toy"
          ? "bench"
          : zone === "floor" || zone === "bin"
            ? "floor"
            : fallZone(p) === "bench"
              ? "bench"
              : "floor";
      st.moveRidge({ zone: to, ...p });
      return;
    }
    if (item.kind === "tool") {
      if (zone === null) return st.returnTool(item.tool);
      const target: ToolTarget =
        zone === "pegboard"
          ? { zone: "hook", hook: hookAt(p) }
          : zone === "toy" || zone === "bench" || zone === "floor"
            ? { zone, ...p }
            : zone === "bin"
              ? { zone: "floor", ...p } // a tool dropped at the bin lands on the floor in front of it
              : { zone: fallZone(p), ...p }; // let go over the wall: it falls onto what is below
      st.dropTool(item.tool, target);
    } else {
      const to: ScrapPlace | null =
        zone === "bin" ? "bin" : zone === "bench" || zone === "toy" ? "bench" : zone === "floor" ? "floor" : null;
      if (to) st.moveScrap(item.id, { zone: to, ...p });
    }
  };

  const onDragCancel = () => {
    if (dragging?.kind === "tool") store.getState().returnTool(dragging.tool);
    setDragging(null);
    strokes.current = null;
  };

  const endKbSanding = () => {
    setKbSanding(false);
    sceneRef.current?.querySelector<HTMLElement>('[aria-label="Sanding block"]')?.focus();
  };

  const pulseFirstTool = s.stationId === 1 && !s.anyPickup;
  const needsTin = step?.tin && !s.tins[step.tin] ? step.tin : null;
  const needsRidge = ridgeNeeded(s);
  const toyLabel = `${s.project.name}${step ? `. Next: ${needsRidge ? "ridge piece and " : ""}${needsTin ? `${tinLabel(needsTin, s.project.fasteners)} and ` : ""}${TOOL_LABELS[step.tool].toLowerCase()}` : ""}`;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div className="scene-wrap">
        <div className="scene" ref={sceneRef} data-testid={tid("scene")} data-station={s.stationId}>
          <Backdrop />
          <DropZone id="scene" rect={{ x: 0, y: 0, w: 100, h: 100 }} className="zone--scene" />
          <DropZone id="pegboard" rect={PEGBOARD} className="pegboard" testId="pegboard">
            {HOOKS.map((h, i) => (
              <span
                key={i}
                className="hook"
                style={{
                  left: `${((h.x - PEGBOARD.x) / PEGBOARD.w) * 100}%`,
                  top: `${((h.y - PEGBOARD.y) / PEGBOARD.h) * 100}%`,
                }}
              />
            ))}
          </DropZone>
          <div className="shelf" style={rectStyle(SHELF)} />
          <div className="cubby" style={rectStyle(CUBBY)} aria-hidden="true" />
          <SweepZone id="bench" rect={BENCH} store={store} toScene={toScene} className="zone--bench" />
          <div className="bench" style={{ left: `${BENCH.x - 2}%`, width: `${BENCH.w + 4}%` }} aria-hidden="true">
            <div className="bench-top" />
            <div className="bench-leg bench-leg--l" />
            <div className="bench-leg bench-leg--r" />
          </div>
          <SweepZone id="floor" rect={FLOOR} store={store} toScene={toScene} className="zone--floor" />
          <DropZone id="bin" rect={BIN} className="bin" testId="bin">
            <BinArt />
          </DropZone>
          <DropZone id="toy" rect={TOY} className={`toy ${step ? "is-current" : ""}`} testId="toy" label={toyLabel}>
            <div
              key={s.buildTick}
              className={`toy-body ${s.buildTick > 0 ? "is-built" : ""}`}
              style={{ "--smooth": smoothness(s.sandStrokes) } as CSSProperties}
              data-testid={tid("toy-body")}
              data-smooth={smoothness(s.sandStrokes).toFixed(2)}
            >
              <ToyArt project={s.project} stage={s.stepsDone} paint={s.paint} />
              {s.buildTick > 0 && <BuildBurst tool={s.lastBuildTool} testId={tid("build-burst")} />}
            </div>
            {step && !s.painting && (
              <StepBadge
                variant="toy"
                tool={step.tool}
                tin={needsTin}
                ridge={needsRidge}
                testId={tid("step-badge")}
                step={step.id}
              />
            )}
          </DropZone>

          {TINS.map((tin) => (
            <TinOnShelf key={tin} tin={tin} store={store} pulse={needsTin === tin} />
          ))}
          {commitments && <RequestShelf commitments={commitments} />}
          <PropsBin store={store} />
          {s.scraps
            .filter((x) => x.loc.at !== "bin")
            .map((x) => (
              <ScrapPiece
                key={x.id}
                id={x.id}
                loc={x.loc}
                hidden={dragging?.kind === "scrap" && dragging.id === x.id}
                onMenu={() => setMenu({ kind: "scrap", id: x.id })}
              />
            ))}
          {s.ridge && s.ridge.at !== "used" && (
            <RidgePiece
              loc={s.ridge}
              hidden={dragging?.kind === "ridge"}
              pulse={needsRidge}
              onMenu={() => setMenu({ kind: "ridge" })}
            />
          )}
          {TOOL_IDS.map((t) => (
            <ToolPiece
              key={t}
              tool={t}
              loc={s.tools[t]}
              hidden={(dragging?.kind === "tool" && dragging.tool === t) || (kbSanding && t === "sanding_block")}
              pulse={pulseFirstTool && step?.tool === t}
              cue={t === "sanding_block" && s.sandingCue && !frozen ? s.sandingGlow : null}
              onMenu={() => setMenu({ kind: "tool", tool: t })}
            />
          ))}

          {s.painting && <PaintPicker store={store} />}
          {menu && <MoveMenu item={menu} store={store} onClose={() => setMenu(null)} onSand={() => setKbSanding(true)} />}
          {kbSanding && <KeyboardSanding store={store} onDone={endKbSanding} />}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragging ? <DragGhost item={dragging} store={store} /> : null}</DragOverlay>
    </DndContext>
  );
}

function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="window" style={rectStyle(WINDOW)}>
        <span className="window-light" />
      </div>
      <div className="floor-boards" style={rectStyle(FLOOR)} />
    </div>
  );
}

function DropZone({
  id,
  rect,
  className,
  testId,
  label,
  children,
}: {
  id: Zone;
  rect: Rect;
  className?: string;
  testId?: string;
  label?: string;
  children?: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id });
  const tid = useTestId();
  return (
    <div
      ref={setNodeRef}
      className={`zone ${className ?? ""}`}
      style={rectStyle(rect)}
      data-testid={testId && tid(testId)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {children}
    </div>
  );
}

/**
 * Bench and floor: drop zones that also take the sweep gesture. Pressing on an empty spot and
 * dragging across scraps sends the scraps it passes into the bin (PRD §5.4), with the same
 * plain treatment as any other placement.
 */
function SweepZone({
  id,
  rect,
  store,
  toScene,
  className,
}: {
  id: "bench" | "floor";
  rect: Rect;
  store: StationStore;
  toScene: (x: number, y: number) => Point;
  className: string;
}) {
  const { setNodeRef } = useDroppable({ id });
  const tid = useTestId();
  const swept = useRef<Set<number> | null>(null);
  const last = useRef<Point | null>(null);

  const touch = (p: Point) => {
    const prev = last.current ?? p;
    last.current = p;
    const steps = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / 1.5));
    for (const scrap of store.getState().scraps) {
      if (scrap.loc.at === "bin" || swept.current!.has(scrap.id)) continue;
      for (let i = 0; i <= steps; i++) {
        const x = prev.x + ((p.x - prev.x) * i) / steps;
        const y = prev.y + ((p.y - prev.y) * i) / steps;
        if (Math.abs(scrap.loc.x - x) < 2.6 && Math.abs(scrap.loc.y - y) < 4.2) {
          swept.current!.add(scrap.id);
          break;
        }
      }
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    swept.current = new Set();
    last.current = null;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touch(toScene(e.clientX, e.clientY));
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (swept.current) touch(toScene(e.clientX, e.clientY));
  };
  const onPointerUp = () => {
    const ids = swept.current;
    swept.current = null;
    last.current = null;
    if (ids && ids.size > 0) store.getState().sweep([...ids]);
  };

  return (
    <div
      ref={setNodeRef}
      className={`zone zone--sweep ${className}`}
      style={rectStyle(rect)}
      data-testid={tid(`zone-${id}`)}
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}

function toolStyle(loc: ToolLoc): CSSProperties {
  if (loc.at === "hook") {
    const h = HOOKS[loc.hook]!;
    return { left: `${h.x}%`, top: `${h.y}%` };
  }
  return { left: `${loc.x}%`, top: `${loc.y}%` };
}

function ToolPiece({
  tool,
  loc,
  hidden,
  pulse,
  cue,
  onMenu,
}: {
  tool: ToolId;
  loc: ToolLoc;
  hidden: boolean;
  pulse: boolean;
  /** The sanding block's one-time cue (PRD §7.2), with its configured strength. */
  cue: "faint" | "strong" | null;
  onMenu: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `tool:${tool}`,
    data: { kind: "tool", tool } satisfies DragItem,
  });
  const upright = loc.at === "hook";
  const tid = useTestId();
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`item tool ${upright ? "tool--upright" : "tool--flat"} ${hidden ? "is-lifted" : ""} ${pulse ? "is-pulsing" : ""} ${cue ? `sanding-cue sanding-cue--${cue}` : ""}`}
      style={{ ...toolStyle(loc), zIndex: upright ? 4 : 6 + toolIndex(tool) }}
      aria-label={TOOL_LABELS[tool]}
      aria-roledescription={attributes["aria-roledescription"]}
      aria-describedby={attributes["aria-describedby"]}
      aria-haspopup="menu"
      data-testid={tid(`tool-${tool}`)}
      data-at={loc.at}
      onClick={onMenu}
      {...listeners}
    >
      <ToolArt tool={tool} upright={upright} />
    </button>
  );
}

/** The ridge piece (planning aids, station 3): on its sill until it is taken; it pulses only when the roof needs it. */
function RidgePiece({ loc, hidden, pulse, onMenu }: { loc: RidgeLoc; hidden: boolean; pulse: boolean; onMenu: () => void }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: "ridge", data: { kind: "ridge" } satisfies DragItem });
  const tid = useTestId();
  const at = loc.at === "bench" || loc.at === "floor" ? loc : RIDGE_SILL;
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`item ridge ${hidden ? "is-lifted" : ""} ${pulse ? "is-pulsing" : ""}`}
      style={{ left: `${at.x}%`, top: `${at.y}%` }}
      aria-label="Ridge piece"
      aria-roledescription={attributes["aria-roledescription"]}
      aria-describedby={attributes["aria-describedby"]}
      aria-haspopup="menu"
      data-testid={tid("ridge")}
      data-at={loc.at}
      onClick={onMenu}
      {...listeners}
    >
      <RidgeArt />
    </button>
  );
}

function DragGhost({ item, store }: { item: DragItem; store: StationStore }) {
  const loc = useStore(store, (s) => (item.kind === "tool" ? s.tools[item.tool] : null));
  if (item.kind === "ridge") {
    return (
      <div className="ghost ghost--ridge">
        <RidgeArt />
      </div>
    );
  }
  if (item.kind === "scrap") {
    return (
      <div className="ghost ghost--scrap">
        <ScrapArt variant={item.id} />
      </div>
    );
  }
  return (
    <div className="ghost">
      <ToolArt tool={item.tool} upright={loc?.at === "hook"} />
    </div>
  );
}

/**
 * Building juice (PRD §5.7): a puff when a step completes, in the look of the step's tool
 * (sawdust, sparks, paint). Tidying never gets this: only `buildTick` mounts it.
 */
function BuildBurst({ tool, testId }: { tool: ToolId | null; testId: string | undefined }) {
  return (
    <span className="sawdust" data-tool={tool ?? undefined} data-testid={testId} aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} style={{ "--i": i } as CSSProperties} />
      ))}
    </span>
  );
}

function PaintPicker({ store }: { store: StationStore }) {
  const project = useStore(store, (s) => s.project);
  const paint = useStore(store, (s) => s.paint);
  return (
    <div className="paint-picker" role="group" aria-label="Paint" data-testid="paint-picker">
      {project.paintParts.map((part) => (
        <div key={part.id} className="paint-row" role="radiogroup" aria-label={part.label}>
          <span className="paint-part">{part.label}</span>
          {project.colors.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={paint[part.id] === c.id}
              aria-label={c.label}
              className={`swatch ${paint[part.id] === c.id ? "is-on" : ""}`}
              style={{ "--swatch": c.hex } as CSSProperties}
              data-testid={`paint-${part.id}-${c.id}`}
              onClick={() => store.getState().choosePaint(part.id, c.id)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Destinations for the keyboard / click alternative to dragging, in fixed alphabetical order (PRD §13). */
function destinations(
  item: DragItem,
  tools: Record<ToolId, ToolLoc>,
  items: readonly RequestDef[],
  commitments: CommitmentStore | null,
): { label: string; go: (st: ReturnType<StationStore["getState"]>) => void }[] {
  if (item.kind === "ridge") {
    return [
      { label: "Bench", go: (st) => st.moveRidge({ zone: "bench", ...keyboardSpot("bench", TOOL_IDS.length + 5) }) },
      { label: "Floor", go: (st) => st.moveRidge({ zone: "floor", ...keyboardSpot("floor", TOOL_IDS.length + 5) }) },
    ];
  }
  if (item.kind === "scrap") {
    const spot = (z: "bench" | "floor") => keyboardSpot(z, TOOL_IDS.length + (item.id % 6));
    return [
      { label: "Bench", go: (st) => st.moveScrap(item.id, { zone: "bench", ...spot("bench") }) },
      { label: "Bin", go: (st) => st.moveScrap(item.id, { zone: "bin", x: 0, y: 0 }) },
      { label: "Floor", go: (st) => st.moveScrap(item.id, { zone: "floor", ...spot("floor") }) },
    ];
  }
  const t = item.tool;
  const move = (target: ToolTarget) => (st: ReturnType<StationStore["getState"]>) => {
    st.pickUp(t);
    st.dropTool(t, target);
  };
  const taken = new Set(
    TOOL_IDS.filter((o) => o !== t && tools[o].at === "hook").map((o) => (tools[o] as { hook: number }).hook),
  );
  const hooks = Array.from({ length: HOOK_COUNT }, (_, i) => i)
    .filter((i) => !taken.has(i))
    .map((i) => ({ label: `Hook ${i + 1}`, go: move({ zone: "hook", hook: i }) }));
  const i = toolIndex(t);
  const list = [
    { label: "Bench", go: move({ zone: "bench", ...keyboardSpot("bench", i) }) },
    { label: "Floor", go: move({ zone: "floor", ...keyboardSpot("floor", i) }) },
    ...hooks,
    { label: "Shelf", go: move({ zone: "other", ...keyboardSpot("other", i) }) },
    { label: "Toy", go: move({ zone: "toy", ...keyboardSpot("toy", i) }) },
    // requested items on the request shelf (only accepted ones not made yet)
    ...items.map((r) => ({
      label: r.item,
      go: (st: ReturnType<StationStore["getState"]>) => {
        st.pickUp(t);
        toolOnItem(st, commitments, t, r, { zone: "floor", ...keyboardSpot("floor", i) });
      },
    })),
  ];
  return list.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
}

function MoveMenu({
  item,
  store,
  onClose,
  onSand,
}: {
  item: DragItem;
  store: StationStore;
  onClose: () => void;
  onSand: () => void;
}) {
  const tools = useStore(store, (s) => s.tools);
  const scraps = useStore(store, (s) => s.scraps);
  const items = useOpenItems();
  const commitments = useCommitments();
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);
  const close = () => {
    onClose();
    opener.current?.focus?.();
  };
  const ridge = useStore(store, (s) => s.ridge);
  const anchor: Point =
    item.kind === "ridge"
      ? ridge && (ridge.at === "bench" || ridge.at === "floor")
        ? ridge
        : RIDGE_SILL
      : item.kind === "tool"
        ? tools[item.tool].at === "hook"
          ? HOOKS[(tools[item.tool] as { hook: number }).hook]!
          : (tools[item.tool] as Point)
        : (scraps.find((x) => x.id === item.id)?.loc ?? { x: 50, y: 50 });
  const name = item.kind === "tool" ? TOOL_LABELS[item.tool] : item.kind === "ridge" ? "Ridge piece" : "Wood scrap";
  return (
    <div
      ref={ref}
      className="move-menu"
      role="menu"
      aria-label={`Move ${name.toLowerCase()} to`}
      style={{ left: `${Math.min(80, anchor.x)}%`, top: `${Math.min(60, anchor.y + 4)}%` }}
      data-testid="move-menu"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
        }
      }}
    >
      <p className="move-menu-title">{name}</p>
      {destinations(item, tools, items, commitments).map((d) => (
        <button
          key={d.label}
          type="button"
          role="menuitem"
          className="move-menu-item"
          onClick={() => {
            const st = store.getState();
            if (d.label === "Toy" && item.kind === "tool" && item.tool === "sanding_block" && st.canSand()) {
              // the sanding block onto the finished toy: hold it there to sand with the arrow keys
              st.pickUp("sanding_block");
              onClose();
              onSand();
              return;
            }
            d.go(st);
            close();
          }}
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The reward moment (PRD §5.6): identical for every player, whatever the workshop looks like.
 * Sailboat: across the pond. Locomotive: along the track. Birdhouse: hung in the garden, birds come.
 */
function TestScene({ store }: { store: StationStore }) {
  const project = useStore(store, (s) => s.project);
  const paint = useStore(store, (s) => s.paint);
  return (
    <div
      className={`test-scene test-scene--${project.id}`}
      data-testid="test-scene"
      role="img"
      aria-label={`${project.name} test`}
    >
      <div className="test-sky" />
      <div className="test-ground" />
      {project.id === "birdhouse" && <div className="test-branch" />}
      <div className="test-toy">
        <ToyArt project={project} stage={project.steps.length} paint={paint} />
      </div>
      {project.id === "locomotive" && (
        <div className="test-puffs">
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      )}
      {project.id === "birdhouse" &&
        [0, 1].map((i) => (
          <svg key={i} className="test-bird" viewBox="0 0 40 24" style={{ "--i": i } as CSSProperties}>
            <path d="M2 14c8-10 14-10 18 0 4-10 10-10 18 0-6-4-12-3-18 4-6-7-12-8-18-4z" fill="#4b4a52" />
          </svg>
        ))}
    </div>
  );
}
