import { LANE, progressOn } from "../city/geometry.ts";
import { pointAt, type Path } from "../city/plan.ts";
import { forwardSpeed, turnTo, type Car, type Input } from "../sim/car.ts";

/**
 * Drives the cab along a path with the same six keys as a player (tests and playtest bots; loaded
 * in debug-capable builds only). Looks a little ahead, brakes for corners, keeps right.
 */
export function createPilot(path: Path, top = 520) {
  let s = 0;
  /** `right`: how far right of the middle line to drive; negative passes cars that wait. */
  return (car: Car, right: number = LANE * 0.55): Input => {
    const p = progressOn(path, car.x, car.y, s, 700);
    if (p.d < 200) s = p.s;
    const v = Math.max(0, forwardSpeed(car));
    const aim = (d: number) => {
      const q = pointAt(path.pts, path.cum, s + d);
      const off = path.length - s < 200 ? 0 : right;
      return { x: q.x - Math.sin(q.angle) * off, y: q.y + Math.cos(q.angle) * off, angle: q.angle };
    };
    const a = aim(55 + v * 0.3);
    const turn = turnTo(car.heading, Math.atan2(a.y - car.y, a.x - car.x));
    // the sharpest bend coming up decides the speed
    const here = aim(0).angle;
    let bend = 0;
    for (let d = 40; d < 130 + v * 0.75; d += 40) bend = Math.max(bend, Math.abs(turnTo(here, aim(d).angle)));
    const want = Math.abs(turn) > 1.2 ? 110 : top - (top - 190) * Math.min(1, bend / 1.1);
    return { up: v < want, down: v > want + 45, left: turn < -0.07, right: turn > 0.07, handbrake: false };
  };
}
