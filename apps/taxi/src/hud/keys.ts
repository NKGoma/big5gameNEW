import type { Input } from "../sim/car.ts";

const KEYS: Record<string, keyof Input> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "handbrake",
};

/**
 * Arrows or WASD drive, space is the handbrake (PRD §2). While the cab is driven these keys never
 * scroll the page or press a focused button; in every menu they keep their normal meaning.
 */
export function attachDrivingKeys(
  input: Input,
  driving: () => boolean,
  onNumber: (n: number) => void,
  /** Any other key, also in a stop; true: it meant something here. */
  onKey: (code: string) => boolean = () => false,
  /** A driving key went down (also while the cab cannot move). */
  onPress: () => void = () => {},
): () => void {
  const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  const down = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!KEYS[e.code] && !typing(e) && !e.repeat && onKey(e.code)) return e.preventDefault();
    if (!driving()) return;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (digit && !e.repeat) onNumber(Number(digit[1]));
    const k = KEYS[e.code];
    if (!k || typing(e)) return;
    e.preventDefault();
    if (!e.repeat) onPress();
    input[k] = true;
  };
  const up = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k) return;
    input[k] = false;
    if (driving() && !typing(e)) e.preventDefault();
  };
  const clear = () => {
    for (const k of Object.values(KEYS)) input[k] = false;
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", clear);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", clear);
    clear();
  };
}
