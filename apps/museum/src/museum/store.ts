import {
  SLOT_COUNT,
  type FrameStyle,
  type FurnitureItem,
  type LightingPreset,
  type MuseumSettings,
  type WallColor,
} from "@little-worlds/schema";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { Logger } from "@little-worlds/measurement";
import { computeAutofill, type FillStep } from "./autofill.ts";

export type PlaceSource = "drag" | "tap" | "keyboard";

export interface MuseumState {
  wall: (string | null)[];
  /** Favorites, kept in archive order. */
  favorites: string[];
  settings: MuseumSettings;
  archiveOpen: boolean;
  /** The archive has been opened at least once (its glow affordance stops). */
  archiveSeen: boolean;
  /** At least one artwork has been placed (the first-slot shimmer stops). */
  hasPlaced: boolean;
  /** Editing is locked while the museum is open. */
  locked: boolean;
}

export interface MuseumActions {
  setArchiveOpen(open: boolean): void;
  toggleFavorite(id: string, from: "inspect" | "thumb"): void;
  /** Place an archive artwork on a slot; an artwork already on the wall is moved (swap). */
  place(id: string, slot: number, source: PlaceSource): void;
  swap(slotA: number, slotB: number): void;
  remove(slot: number): void;
  autofill(trigger: "button" | "on_open"): FillStep[];
  setWall(value: WallColor): void;
  setLighting(value: LightingPreset): void;
  /** slot undefined = all frames at once. */
  setFrame(value: FrameStyle, slot?: number): void;
  toggleFurniture(item: FurnitureItem): void;
  /** Open the museum: auto-fill, log the final state, lock editing. */
  openMuseum(): void;
  unlock(): void;
}

export type MuseumStore = StoreApi<MuseumState & MuseumActions>;

export const DEFAULT_SETTINGS: MuseumSettings = {
  wall: "warm-white",
  lighting: "daylight",
  frames: Array<FrameStyle>(SLOT_COUNT).fill("thin-black"),
  furniture: [],
};

/**
 * Game state for the museum phase. Its inputs are the participant's archive order and the
 * logger only — never Mode B ratings (guardrail 12). Every action logs exactly what happened.
 */
export function createMuseumStore(order: readonly string[], logger: Logger): MuseumStore {
  const inOrder = (ids: Iterable<string>) => {
    const set = new Set(ids);
    return order.filter((id) => set.has(id));
  };

  return createStore<MuseumState & MuseumActions>()((set, get) => {
    const editable = () => !get().locked;

    const applyFill = (trigger: "button" | "on_open"): FillStep[] => {
      const { wall, favorites } = get();
      const steps = computeAutofill(wall, new Set(favorites), order);
      if (trigger === "on_open" && steps.length === 0) return steps;
      const next = wall.slice();
      for (const s of steps) next[s.slot] = s.artworkId;
      set({ wall: next, hasPlaced: get().hasPlaced || steps.length > 0 });
      logger.log("autofill", { trigger, filled: steps.map((s) => ({ slot: s.slot, artworkId: s.artworkId })) });
      for (const s of steps)
        logger.log("slot_place", { artworkId: s.artworkId, slot: s.slot, source: "auto", replacedArtworkId: null });
      return steps;
    };

    return {
      wall: Array<string | null>(SLOT_COUNT).fill(null),
      favorites: [],
      settings: { ...DEFAULT_SETTINGS, frames: DEFAULT_SETTINGS.frames.slice(), furniture: [] },
      archiveOpen: false,
      archiveSeen: false,
      hasPlaced: false,
      locked: false,

      setArchiveOpen(open) {
        if (get().archiveOpen === open) return;
        set({ archiveOpen: open, archiveSeen: get().archiveSeen || open });
        logger.log("archive_toggle", { open });
      },

      toggleFavorite(id, from) {
        if (!editable()) return;
        const favs = new Set(get().favorites);
        const on = !favs.has(id);
        if (on) favs.add(id);
        else favs.delete(id);
        set({ favorites: inOrder(favs) });
        logger.log("favorite_toggle", { artworkId: id, on, from });
      },

      place(id, slot, source) {
        if (!editable() || slot < 0 || slot >= SLOT_COUNT) return;
        const wall = get().wall;
        const current = wall.indexOf(id);
        if (current === slot) return;
        if (current !== -1) {
          get().swap(current, slot);
          return;
        }
        const replaced = wall[slot] ?? null;
        const next = wall.slice();
        next[slot] = id;
        set({ wall: next, hasPlaced: true });
        logger.log("slot_place", { artworkId: id, slot, source, replacedArtworkId: replaced });
      },

      swap(slotA, slotB) {
        if (!editable() || slotA === slotB) return;
        const wall = get().wall.slice();
        if (wall[slotA] === null && wall[slotB] === null) return;
        const tmp = wall[slotA] ?? null;
        wall[slotA] = wall[slotB] ?? null;
        wall[slotB] = tmp;
        // frames belong to slots, not paintings: they stay put
        set({ wall });
        logger.log("slot_swap", { slotA, slotB });
      },

      remove(slot) {
        if (!editable()) return;
        const wall = get().wall.slice();
        const id = wall[slot];
        if (!id) return;
        wall[slot] = null;
        set({ wall });
        logger.log("slot_remove", { artworkId: id, slot });
      },

      autofill(trigger) {
        if (!editable()) return [];
        return applyFill(trigger);
      },

      setWall(value) {
        if (!editable() || get().settings.wall === value) return;
        set({ settings: { ...get().settings, wall: value } });
        logger.log("customize", { target: "wall", value });
      },

      setLighting(value) {
        if (!editable() || get().settings.lighting === value) return;
        set({ settings: { ...get().settings, lighting: value } });
        logger.log("customize", { target: "lighting", value });
      },

      setFrame(value, slot) {
        if (!editable()) return;
        const frames = get().settings.frames.slice();
        if (slot === undefined) {
          if (frames.every((f) => f === value)) return;
          frames.fill(value);
          set({ settings: { ...get().settings, frames } });
          logger.log("customize", { target: "frame", value });
        } else {
          if (frames[slot] === value) return;
          frames[slot] = value;
          set({ settings: { ...get().settings, frames } });
          logger.log("customize", { target: "frame", value, slot });
        }
      },

      toggleFurniture(item) {
        if (!editable()) return;
        const has = get().settings.furniture.includes(item);
        const furniture = has ? get().settings.furniture.filter((f) => f !== item) : [...get().settings.furniture, item];
        set({ settings: { ...get().settings, furniture } });
        logger.log("customize", { target: "furniture", value: `${item}:${has ? "off" : "on"}` });
      },

      openMuseum() {
        if (get().locked) return;
        applyFill("on_open");
        const { wall, favorites, settings } = get();
        logger.log("museum_open", {
          wall: wall.slice(),
          favorites: favorites.slice(),
          settings: { ...settings, frames: settings.frames.slice(), furniture: settings.furniture.slice() },
        });
        set({ locked: true });
      },

      unlock() {
        set({ locked: false });
      },
    };
  });
}
