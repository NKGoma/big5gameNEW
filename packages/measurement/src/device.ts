import type { DeviceClass, PayloadFor } from "@little-worlds/schema";

type PointerType = PayloadFor<"device_info">["pointerType"];

function mq(query: string): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export function primaryPointerType(): PointerType {
  if (mq("(pointer: fine)")) return "mouse";
  if (mq("(pointer: coarse)")) return "touch";
  return "unknown";
}

/** Phones and tablets (coarse primary pointer, no hover) count as "mobile". */
export function deviceClass(): DeviceClass {
  if (mq("(pointer: coarse)") && mq("(hover: none)")) return "mobile";
  return "desktop";
}

export function deviceInfo(): PayloadFor<"device_info"> {
  return {
    userAgent: navigator.userAgent.slice(0, 512),
    viewportW: Math.round(window.innerWidth),
    viewportH: Math.round(window.innerHeight),
    devicePixelRatio: window.devicePixelRatio > 0 ? window.devicePixelRatio : 1,
    pointerType: primaryPointerType(),
  };
}
