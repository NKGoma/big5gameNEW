import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RADIO_STATIONS } from "@little-worlds/schema";
import { afterEach, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { createRadio } from "../audio/radio.ts";
import { Dashboard } from "./Dashboard.tsx";

afterEach(cleanup);

it("offers the seven stations by name only and tunes with a click", async () => {
  const { session, events } = startedSession();
  const radio = createRadio({ logger: session.logger, stations: RADIO_STATIONS, start: "pop" });
  radio.start();
  render(<Dashboard radio={radio} item="dragon" />);
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
    "1Pop",
    "2Rock",
    "3Jazz",
    "4Classical",
    "5Folk",
    "6Talk",
    "7Off",
  ]);
  await userEvent.click(screen.getByTestId("radio-classical"));
  expect(screen.getByTestId("radio").dataset.station).toBe("classical");
  expect(events().at(-1)).toMatchObject({ type: "radio_change", payload: { from: "pop", to: "classical", source: "click" } });
});
