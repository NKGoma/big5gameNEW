import { TOOL_IDS, type StationId, type Tin, type ToolId } from "@little-worlds/schema";

/**
 * The three toys (workshop PRD §5.5). Identical for every player, in this order.
 *
 * Step → tool mapping and which step needs which tin are implementation choices within the
 * PRD's table (OPEN_QUESTIONS.md, "Workshop M1"): each project uses 4 of the 6 tools, a
 * different combination each time, and opens each tin once.
 */
export interface StepDef {
  /** Logged as `step_complete.step`. */
  id: string;
  /** The part of the toy the step works on (highlighted while the step is current). */
  part: string;
  tool: ToolId;
  /** The tin that must be open for this step (nails/screws, or paint). */
  tin?: Tin;
  /** Wood scraps this step leaves on the bench (sawing). */
  scraps?: number;
  /** The paint step: choosing a color for every paintable part completes it. */
  paint?: true;
}

export interface PaintColor {
  id: string;
  label: string;
  hex: string;
}

export interface ProjectDef {
  id: "sailboat" | "locomotive" | "birdhouse";
  stationId: StationId;
  /** Accessible name of the toy. */
  name: string;
  /** What the fasteners tin holds for this project. */
  fasteners: "nails" | "screws";
  steps: readonly StepDef[];
  paintParts: readonly { id: string; label: string }[];
  colors: readonly PaintColor[];
  /** The Test button (PRD §5.5). */
  testLabel: string;
}

/** Sawing leaves this many scraps on the bench, at fixed positions (PRD §5.4). */
export const SCRAPS_PER_SAW_STEP = 6;

export const PROJECTS: readonly ProjectDef[] = [
  {
    id: "sailboat",
    stationId: 1,
    name: "Sailboat",
    fasteners: "nails",
    steps: [
      { id: "saw_hull", part: "hull", tool: "saw", scraps: SCRAPS_PER_SAW_STEP },
      { id: "assemble_hull", part: "hull", tool: "hammer", tin: "fasteners" },
      { id: "attach_mast_sail", part: "mast", tool: "clamp" },
      { id: "paint", part: "hull", tool: "brush", tin: "paint", paint: true },
    ],
    paintParts: [
      { id: "hull", label: "Hull" },
      { id: "sail", label: "Sail" },
    ],
    colors: [
      { id: "red", label: "Red", hex: "#c2452d" },
      { id: "blue", label: "Blue", hex: "#2f5d8a" },
      { id: "yellow", label: "Yellow", hex: "#e5b23a" },
      { id: "white", label: "White", hex: "#f4efe4" },
    ],
    testLabel: "Launch boat",
  },
  {
    id: "locomotive",
    stationId: 2,
    name: "Locomotive",
    fasteners: "screws",
    steps: [
      { id: "saw_body", part: "body", tool: "saw", scraps: SCRAPS_PER_SAW_STEP },
      { id: "attach_wheels", part: "wheels", tool: "screwdriver", tin: "fasteners" },
      { id: "fit_chimney", part: "chimney", tool: "hammer" },
      { id: "paint", part: "body", tool: "brush", tin: "paint", paint: true },
    ],
    paintParts: [
      { id: "body", label: "Body" },
      { id: "cab", label: "Cab" },
    ],
    colors: [
      { id: "green", label: "Green", hex: "#3f7a4f" },
      { id: "red", label: "Red", hex: "#b23b2e" },
      { id: "black", label: "Black", hex: "#2b2a28" },
      { id: "blue", label: "Blue", hex: "#355f9e" },
    ],
    testLabel: "Run train",
  },
  {
    id: "birdhouse",
    stationId: 3,
    name: "Birdhouse",
    fasteners: "nails",
    steps: [
      { id: "saw_walls", part: "walls", tool: "saw", scraps: SCRAPS_PER_SAW_STEP },
      { id: "assemble_walls", part: "walls", tool: "clamp" },
      { id: "fit_roof", part: "roof", tool: "hammer", tin: "fasteners" },
      { id: "paint", part: "walls", tool: "brush", tin: "paint", paint: true },
    ],
    paintParts: [
      { id: "walls", label: "Walls" },
      { id: "roof", label: "Roof" },
    ],
    colors: [
      { id: "sky", label: "Sky blue", hex: "#7fb3d5" },
      { id: "mint", label: "Mint", hex: "#8fc9a8" },
      { id: "coral", label: "Coral", hex: "#e08a6d" },
      { id: "cream", label: "Cream", hex: "#efe3c4" },
    ],
    testLabel: "Hang birdhouse",
  },
];

export function projectForStation(stationId: StationId): ProjectDef {
  const p = PROJECTS.find((x) => x.stationId === stationId);
  if (!p) throw new Error(`no project for station ${stationId}`);
  return p;
}

/** The tools a project needs, in tool-wall order. */
export function requiredTools(project: ProjectDef): ToolId[] {
  const used = new Set(project.steps.map((s) => s.tool));
  return TOOL_IDS.filter((t) => used.has(t));
}

export function tinLabel(tin: Tin, fasteners: "nails" | "screws"): string {
  return tin === "paint" ? "Paint tin" : fasteners === "nails" ? "Nails tin" : "Screws tin";
}

/** Accessible tool names (also used in the keyboard menu and the step badge). */
export const TOOL_LABELS: Record<ToolId, string> = {
  hammer: "Hammer",
  screwdriver: "Screwdriver",
  brush: "Paintbrush",
  clamp: "Clamp",
  saw: "Saw",
  sanding_block: "Sanding block",
};
