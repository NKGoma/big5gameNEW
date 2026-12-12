import { DeliveryMenusFileSchema, type Crate, type DeliveryMenu, type Distance, type DockId } from "@little-worlds/schema";
import { hashString, mulberry32, shuffle } from "@little-worlds/measurement";
import raw from "../../data/delivery-menus.json";
import { route, travelMs } from "../canals/graph.ts";

const file = DeliveryMenusFileSchema.parse(raw);

/** The fixed schedule of delivery menus (PRD §6.4), from `data/delivery-menus.json`. */
export const DELIVERY_MENUS: readonly DeliveryMenu[] = file.menus;

/** The treasurer's boat: an existing dock (the miniature railway's), relabeled after the bell. */
export const TRADING_DOCK: DockId = file.tradingDock;

/** The menu at a position of the schedule (it starts again from the top if a player gets that far). */
export const menuAt = (index: number): DeliveryMenu => DELIVERY_MENUS[index % DELIVERY_MENUS.length]!;

/** A menu's crates left to right for one participant (seeded per menu; logged as shown). */
export function cratesShown(menu: DeliveryMenu, seed: number): Crate[] {
  return shuffle(menu.crates, mulberry32(hashString(`delivery-positions:${seed}:${menu.menuId}`)));
}

/** One-way trip from the trading dock with the cargo boat, in ms (a pure function of path length). */
export function tripMs(dock: DockId, cargoSpeedFactor: number): number {
  return Math.round(travelMs(route({ node: TRADING_DOCK }, { node: dock }).length) / cargoSpeedFactor);
}

/** The trip as shown on a crate: rounded to 5 s. */
export const tripSeconds = (dock: DockId, cargoSpeedFactor: number) => Math.round(tripMs(dock, cargoSpeedFactor) / 5000) * 5;

export type { Crate, Distance };
