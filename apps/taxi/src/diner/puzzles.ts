/**
 * The puzzle boxes (v2 PRD §5.2): a different kind at each of the breaks 2 to 4, always one with a few
 * parts and one with more under the same rule. A box is a row of numbers (`cells`); pressing a part
 * changes them. No imports, so that the bots of the e2e tests can use it too.
 *
 * - rotation: dials to turn to the top; turning a dial also turns the one after it
 * - slider: tiles to slide into order; 0 is the gap, which ends up last
 * - sequence: a row of colored beads that goes on; pressing a loose bead changes its color
 */
export type PuzzleType = "rotation" | "slider" | "sequence";
export interface BoxSpec {
  /** rotation: dials; slider: tiles per side; sequence: loose beads at the end of the row. */
  size: number;
  /** sequence: the finished row, by color. */
  row?: readonly number[];
}

export const DIAL_STEPS = 6;
export const BEAD_COLORS = 3;

/** Numbers from the seed, 0 to 1. */
type Rnd = () => number;

export function startCells(type: PuzzleType, spec: BoxSpec, rnd: Rnd): number[] {
  switch (type) {
    case "rotation":
      return Array.from({ length: spec.size }, () => 1 + Math.floor(rnd() * (DIAL_STEPS - 1)));
    case "slider": {
      // from the finished order backwards, never undoing the last move
      const n = spec.size * spec.size;
      let cells = Array.from({ length: n }, (_, i) => (i + 1) % n);
      let last = -1;
      const moves = spec.size === 2 ? 4 : 9;
      for (let k = 0; k < moves; k++) {
        const gap = cells.indexOf(0);
        const from = around(gap, spec.size).filter((i) => i !== last);
        const i = from[Math.floor(rnd() * from.length)]!;
        cells = swap(cells, i, gap);
        last = gap;
      }
      return cells;
    }
    case "sequence": {
      const row = spec.row!;
      // a loose bead never starts in the color it ends in
      return row.map((c, i) => (i < row.length - spec.size ? c : (c + 1 + Math.floor(rnd() * (BEAD_COLORS - 1))) % BEAD_COLORS));
    }
  }
}

export function press(type: PuzzleType, spec: BoxSpec, cells: readonly number[], i: number): number[] {
  switch (type) {
    case "rotation":
      return cells.map((v, k) => (k === i || k === i + 1 ? (v + 1) % DIAL_STEPS : v));
    case "slider": {
      const gap = cells.indexOf(0);
      return around(gap, spec.size).includes(i) ? swap(cells, i, gap) : [...cells];
    }
    case "sequence":
      return cells.map((v, k) => (k === i && k >= cells.length - spec.size ? (v + 1) % BEAD_COLORS : v));
  }
}

export function isOpen(type: PuzzleType, spec: BoxSpec, cells: readonly number[]): boolean {
  switch (type) {
    case "rotation":
      return cells.every((v) => v === 0);
    case "slider":
      return cells.every((v, i) => v === (i + 1) % cells.length);
    case "sequence":
      return cells.every((v, i) => v === spec.row![i]);
  }
}

/** The presses that open a box, in order (tests and bots). */
export function solution(type: PuzzleType, spec: BoxSpec, start: readonly number[]): number[] {
  if (type === "slider") return slide(spec, start);
  const out: number[] = [];
  let now = [...start];
  for (let i = 0; i < now.length; i++) {
    const want = type === "rotation" ? 0 : spec.row![i]!;
    while (now[i] !== want) {
      now = press(type, spec, now, i);
      out.push(i);
    }
  }
  return out;
}

/** The tiles next to a place. */
function around(i: number, side: number): number[] {
  const x = i % side;
  return [x > 0 ? i - 1 : -1, x < side - 1 ? i + 1 : -1, i - side, i + side].filter((k) => k >= 0 && k < side * side);
}
function swap(cells: readonly number[], a: number, b: number): number[] {
  const out = [...cells];
  [out[a], out[b]] = [out[b]!, out[a]!];
  return out;
}
/** The shortest way, by looking at every position in turn. */
function slide(spec: BoxSpec, start: readonly number[]): number[] {
  const seen = new Map<string, { from: string; i: number } | null>([[start.join(), null]]);
  const queue = [[...start]];
  for (let cells = queue.shift(); cells; cells = queue.shift()) {
    if (isOpen("slider", spec, cells)) {
      const way: number[] = [];
      for (let k = seen.get(cells.join()); k; k = seen.get(k.from)) way.unshift(k.i);
      return way;
    }
    const gap = cells.indexOf(0);
    for (const i of around(gap, spec.size)) {
      const next = swap(cells, i, gap);
      const key = next.join();
      if (seen.has(key)) continue;
      seen.set(key, { from: cells.join(), i });
      queue.push(next);
    }
  }
  return [];
}
