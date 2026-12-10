import AxeBuilder from "@axe-core/playwright";
import type { StationId } from "@little-worlds/schema";
import { expect, test, type Page } from "@playwright/test";
import { projectForStation } from "../src/projects/projects.ts";
import {
  acceptConsent,
  answerOffer,
  buildStation,
  drag,
  dragLikeAPerson,
  dragToScene,
  expectCleanLog,
  leaveStation,
  makeItem,
  middleOf,
  MODULES_OFF,
  ofType,
  openWorkshop,
  runTest,
  tidyByDragging,
  waitForServerEvent,
} from "./helpers.ts";

const STATIONS: readonly StationId[] = [1, 2, 3];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Consent, intro, Begin: station 1 opens (with the commitments module on, under its request). */
async function enterStation(page: Page) {
  await acceptConsent(page);
  await expect(page.getByText("The village festival is in three days.")).toBeVisible();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("station")).toBeVisible();
}

/** The request offered on arrival at each station, before building (PRD §7.1). */
const ON_ARRIVAL: Record<StationId, string> = { 1: "top", 2: "whistle", 3: "yoyo" };

/** No request appears between a station's test_pressed and its station_leave (PRD §7.1). */
function expectNoOfferAfterTests(events: Parameters<typeof ofType>[0]) {
  for (const id of STATIONS) {
    const test = ofType(events, "test_pressed").find((e) => e.payload.stationId === id)!.seq;
    const leave = ofType(events, "station_leave").find((e) => e.payload.stationId === id)!.seq;
    // the dialog (offer and answer); making an item there is the player's own choice and allowed
    const dialog = ["commitment_offer", "commitment_response"];
    expect(events.filter((e) => dialog.includes(e.type) && e.seq > test && e.seq < leave)).toEqual([]);
  }
}

/** A station as it is entered: every tool on its hook, both tins closed, no scraps (PRD §4). */
async function expectCleanStation(page: Page) {
  await expect(page.locator('[data-testid^="tool-"]')).toHaveCount(6);
  await expect(page.locator('[data-testid^="tool-"]:not([data-at="hook"])')).toHaveCount(0);
  await expect(page.locator('[data-testid^="tin-"][aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByTestId("scrap")).toHaveCount(0);
}

async function finishFestival(page: Page) {
  await expect(page.getByTestId("finish")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("end")).toBeVisible();
}

const NEVER_TIDIED = {
  requiredToolsStored: 0,
  extraToolsOut: 0,
  tinsOpen: 2,
  scrapsSpawned: 6,
  scrapsRemaining: 6,
  clutterItems: 12,
};
const ALL_TIDIED = {
  requiredToolsStored: 4,
  extraToolsOut: 0,
  tinsOpen: 0,
  scrapsSpawned: 6,
  scrapsRemaining: 0,
  clutterItems: 0,
};

test("The speedrun path (never tidy, decline every request): three stations, two walks, the same festival, under 4 minutes", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { study } = await openWorkshop(page, testInfo); // all modules as configured: commitments on
  await enterStation(page);
  let soundToggled = false;
  for (const id of STATIONS) {
    await answerOffer(page, ON_ARRIVAL[id], false);
    if (!soundToggled) {
      await page.getByTestId("sound-toggle").click(); // a covariate, logged; the game is unchanged
      soundToggled = true;
    }
    await expectCleanStation(page);
    // declined requests leave nothing on the request shelf
    await expect(page.locator(".request-shelf")).toHaveCount(1);
    await expect(page.locator(".request-item")).toHaveCount(0);
    await buildStation(page, id);
    await runTest(page, id);
    await expect(page.getByTestId("offer")).toHaveCount(0);
    await expect(page.getByTestId("next-project")).toHaveText(id === 3 ? "Go to the festival" : "Next project");
    if (id < 3) {
      await page.getByTestId("next-project").click();
      // the walk: the station just left (as it was left) and the next one, frozen, with nothing to press
      const walk = page.getByTestId("walk");
      await expect(walk).toBeVisible();
      await expect(walk.locator(".scene-frozen")).toHaveCount(2);
      // checked once, during the walk (a retrying assertion would also pass once the walk is over)
      const buttons = await walk.locator("button").count();
      expect(buttons).toBeGreaterThan(0);
      expect(await walk.locator("[inert] button").count()).toBe(buttons);
      expect(await walk.locator("[data-testid]").count()).toBe(0);
      expect(await walk.getByRole("button").count()).toBe(0);
      await expect(page.getByTestId("station")).toHaveAttribute("data-station", String(id + 1), { timeout: 8000 });
    } else {
      await leaveStation(page, id);
    }
  }
  // the finale: no words, then "Finish" after the scene has played
  const festival = page.getByTestId("festival");
  await expect(festival.getByRole("img", { name: /village festival/ })).toBeVisible();
  await expect(page.getByTestId("finish")).toHaveCount(0);
  expect((await festival.innerText()).trim()).toBe("");
  await finishFestival(page);

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "session_start")[0]!.payload.sound).toEqual({ all: true });
  expect(ofType(events, "sound_toggle").map((e) => e.payload)).toEqual([{ channel: "all", on: false }]);
  expect(ofType(events, "perf_sample").length).toBeGreaterThan(0);
  expect(ofType(events, "phase_enter").map((e) => e.payload.phase)).toEqual([
    "intro",
    "station",
    "walk",
    "station",
    "walk",
    "station",
    "festival",
    "end",
  ]);
  expect(ofType(events, "station_enter").map((e) => e.payload.stationId)).toEqual([1, 2, 3]);
  expect(ofType(events, "station_leave").map((e) => e.payload.stationId)).toEqual([1, 2, 3]);
  expect(ofType(events, "step_complete").map((e) => `${e.payload.stationId}:${e.payload.step}`)).toEqual([
    "1:saw_hull",
    "1:assemble_hull",
    "1:attach_mast_sail",
    "1:paint",
    "2:saw_body",
    "2:attach_wheels",
    "2:fit_chimney",
    "2:paint",
    "3:saw_walls",
    "3:assemble_walls",
    "3:fit_roof",
    "3:paint",
  ]);
  const snaps = ofType(events, "snapshot").map((e) => e.payload);
  expect(snaps.map((p) => `${p.stationId}:${p.trigger}`)).toEqual([
    "1:test",
    "1:leave",
    "2:test",
    "2:leave",
    "3:test",
    "3:leave",
    "3:end",
  ]);
  for (const p of snaps.filter((x) => x.trigger !== "test")) expect(p).toMatchObject(NEVER_TIDIED);
  expect(snaps[1]!.toolLocations).toEqual({
    saw: "bench",
    hammer: "bench",
    clamp: "bench",
    brush: "bench",
    screwdriver: "hook",
    sanding_block: "hook",
  });
  expect(snaps[3]!.toolLocations).toEqual({
    saw: "bench",
    screwdriver: "bench",
    hammer: "bench",
    brush: "bench",
    clamp: "hook",
    sanding_block: "hook",
  });
  expect(snaps[5]!.toolLocations).toEqual({
    saw: "bench",
    clamp: "bench",
    hammer: "bench",
    brush: "bench",
    screwdriver: "hook",
    sanding_block: "hook",
  });
  // three requests offered and declined, each right after arriving at its station (before building)
  expect(ofType(events, "commitment_response").map((e) => e.payload)).toEqual([
    { requestId: "top", accepted: false },
    { requestId: "whistle", accepted: false },
    { requestId: "yoyo", accepted: false },
  ]);
  const offers = ofType(events, "commitment_offer");
  expect(new Set(offers.map((e) => e.payload.answerOrder)).size).toBe(1);
  for (const id of STATIONS) {
    const enter = ofType(events, "station_enter").find((e) => e.payload.stationId === id)!;
    const offer = offers.find((e) => e.payload.requestId === ON_ARRIVAL[id])!;
    expect(offer.seq).toBe(enter.seq + 1);
  }
  expectNoOfferAfterTests(events);
  expect(ofType(events, "commitment_step")).toHaveLength(0);
  // the train set arrived right after the wheels step and was ignored (PRD §15 speedrun)
  const wheels = ofType(events, "step_complete").find((e) => e.payload.step === "attach_wheels")!;
  expect(ofType(events, "trainset_arrive").map((e) => e.seq)).toEqual([wheels.seq + 1]);
  expect(ofType(events, "trainset_enter")).toHaveLength(0);
  // the sanding cue was shown at each station and ignored
  expect(ofType(events, "sanding_cue").map((e) => e.payload.stationId)).toEqual([1, 2, 3]);
  expect(ofType(events, "sanding_stroke")).toHaveLength(0);
  // the festival begins only after station 3's end snapshot, with no requested item handed over
  const festivalStart = ofType(events, "festival_start");
  expect(festivalStart.map((e) => e.payload)).toEqual([{ fulfilledRequests: [] }]);
  const endSnap = ofType(events, "snapshot").find((e) => e.payload.trigger === "end")!;
  expect(endSnap.seq).toBeLessThan(festivalStart[0]!.seq);
  // the speedrun criterion (PRD §13): the whole session, consent to end, in under 4 minutes
  const end = ofType(events, "session_end")[0]!;
  expect(end.t).toBeLessThan(4 * 60_000);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("All modules off, tidying everything at every station: 4 stored, 0 open, 0 scraps three times", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const { study } = await openWorkshop(page, testInfo, { config: MODULES_OFF });
    await enterStation(page);
    for (const id of STATIONS) {
      await expect(page.locator(".request-shelf, .request-item")).toHaveCount(0);
      await expectCleanStation(page);
      await buildStation(page, id);
      await runTest(page, id);
      await tidyByDragging(page);
      await leaveStation(page, id);
    }
    await finishFestival(page);

    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    const snaps = ofType(events, "snapshot").map((e) => e.payload);
    expect(snaps.map((p) => `${p.stationId}:${p.trigger}`)).toEqual([
      "1:test",
      "1:leave",
      "2:test",
      "2:leave",
      "3:test",
      "3:leave",
      "3:end",
    ]);
    for (const p of snaps.filter((x) => x.trigger !== "test")) {
      expect(p).toMatchObject(ALL_TIDIED);
      expect(Object.values(p.toolLocations).every((l) => l === "hook")).toBe(true);
    }
    // module off: no module event at all (PRD §15), and nothing handed over
    expect(events.filter((e) => e.type.startsWith("commitment_"))).toEqual([]);
    expect(ofType(events, "festival_start")[0]!.payload).toEqual({ fulfilledRequests: [] });
  });

  test("Accepting every request and making each item at a different station: all three are handed over", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const { study } = await openWorkshop(page, testInfo);
    await enterStation(page);
    for (const id of STATIONS) {
      await answerOffer(page, ON_ARRIVAL[id], true);
      await expectCleanStation(page);
      // the shelf carries the accepted items from station to station
      await expect(page.locator(".request-item")).toHaveCount(id);
      await buildStation(page, id);
      await makeItem(page, ON_ARRIVAL[id]);
      await runTest(page, id);
      await leaveStation(page, id);
    }
    for (const r of ["top", "whistle", "yoyo"]) await expect(page.getByTestId(`handed-${r}`)).toBeVisible();
    expect((await page.getByTestId("festival").innerText()).trim()).toBe("");
    await finishFestival(page);

    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    expect(ofType(events, "commitment_fulfilled").map((e) => e.payload)).toEqual([
      { requestId: "top", stationId: 1 },
      { requestId: "whistle", stationId: 2 },
      { requestId: "yoyo", stationId: 3 },
    ]);
    expect(ofType(events, "commitment_step")).toHaveLength(6);
    expectNoOfferAfterTests(events);
    expect(ofType(events, "festival_start")[0]!.payload).toEqual({ fulfilledRequests: ["top", "whistle", "yoyo"] });
    // making the items took out no tool the projects do not use
    for (const p of ofType(events, "snapshot").map((e) => e.payload)) expect(p.extraToolsOut).toBe(0);
  });

  test("Keyboard only: a whole session through the alphabetical menu, the walks and the festival", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const { study } = await openWorkshop(page, testInfo);
    await acceptConsent(page);
    await page.getByRole("button", { name: "Begin" }).press("Enter");
    /** On arrival: focus is on the question; Tab goes to the left answer first (the participant's order). */
    const answerByKeyboard = async (accept: boolean) => {
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator("#offer-text")).toBeFocused({ timeout: 8000 });
      const order = await page.getByTestId("offer").getAttribute("data-order");
      const wantedFirst = (order === "accept_first") === accept;
      await page.keyboard.press("Tab");
      if (!wantedFirst) await page.keyboard.press("Tab");
      await expect(dialog.getByRole("button", { name: accept ? "Sure" : "Sorry, not this time" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("offer")).toHaveCount(0);
    };
    const moveTo = async (name: string, place: string) => {
      await page.getByRole("button", { name, exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("menuitem", { name: place }).press("Enter");
    };
    const moveToToy = (name: string) => moveTo(name, "Toy");
    const station = async (
      id: StationId,
      moves: (string | null)[],
      tinNames: string[],
      colors: [string, string, string, string],
    ) => {
      await expect(page.getByTestId("station")).toHaveAttribute("data-station", String(id), { timeout: 8000 });
      // accept the spinning top at station 1, decline the others
      await answerByKeyboard(id === 1);
      const [part1, color1, part2, color2] = colors;
      for (const m of moves) {
        if (m === null) await page.getByRole("button", { name: tinNames.shift()!, exact: true }).press("Enter");
        else await moveToToy(m);
      }
      await page.getByRole("radiogroup", { name: part1 }).getByRole("radio", { name: color1 }).press("Enter");
      await page.getByRole("radiogroup", { name: part2 }).getByRole("radio", { name: color2 }).press("Enter");
      await page.getByTestId("test").press("Enter");
      if (id === 1) {
        // make the spinning top through the menu
        await moveTo("Saw", "Spinning top");
        await moveTo("Hammer", "Spinning top");
        await expect(page.getByTestId("item-top")).toHaveAttribute("data-stage", "2");
      }
      await page.getByTestId("next-project").press("Enter", { timeout: 12_000 });
    };
    // null: open the next tin
    await station(
      1,
      ["Saw", null, "Hammer", "Clamp", null, "Paintbrush"],
      ["Nails tin", "Paint tin"],
      ["Hull", "Blue", "Sail", "Yellow"],
    );
    await station(
      2,
      ["Saw", null, "Screwdriver", "Hammer", null, "Paintbrush"],
      ["Screws tin", "Paint tin"],
      ["Body", "Green", "Cab", "Red"],
    );
    await station(
      3,
      ["Saw", "Clamp", null, "Hammer", null, "Paintbrush"],
      ["Nails tin", "Paint tin"],
      ["Walls", "Mint", "Roof", "Coral"],
    );
    await expect(page.getByTestId("finish")).toBeVisible({ timeout: 8000 });
    await page.getByTestId("finish").press("Enter");
    await expect(page.getByTestId("end")).toBeVisible();

    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    expect(ofType(events, "step_complete")).toHaveLength(12);
    expect(ofType(events, "snapshot").map((e) => e.payload.trigger)).toEqual([
      "test",
      "leave",
      "test",
      "leave",
      "test",
      "leave",
      "end",
    ]);
    expect(ofType(events, "festival_start").map((e) => e.payload)).toEqual([{ fulfilledRequests: ["top"] }]);
    expect(ofType(events, "commitment_response").map((e) => e.payload.accepted)).toEqual([true, false, false]);
    expectNoOfferAfterTests(events);
  });

  test("The request, the station with its shelf, the walk and the festival have no WCAG A/AA violations", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await openWorkshop(page, testInfo);
    const scan = async () => {
      const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    };
    await acceptConsent(page);
    await page.getByRole("button", { name: "Begin" }).click();
    await expect(page.getByTestId("offer")).toBeVisible();
    await scan(); // the first request, over station 1
    await answerOffer(page, "top", true);
    await buildStation(page, 1);
    await scan();
    await runTest(page, 1);
    await page.getByTestId("next-project").click();
    await expect(page.getByTestId("walk")).toBeVisible();
    await scan();
    for (const id of [2, 3] as const) {
      await expect(page.getByTestId("offer")).toBeVisible({ timeout: 8000 });
      await answerOffer(page, ON_ARRIVAL[id], false);
      await buildStation(page, id);
      await runTest(page, id);
      await leaveStation(page, id);
    }
    await scan();
    await expect(page.getByTestId("finish")).toBeVisible({ timeout: 8000 });
    await scan();
  });
});

test("A requested item made with person-like drags: held by the handle, the tool's working end over the item or its badge", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const { study } = await openWorkshop(page, testInfo);
  await enterStation(page);
  await answerOffer(page, "top", true);
  const item = page.getByTestId("item-top");
  // the item shows its next tool the way the toy does: the same badge, never a pulse or glow
  await expect(page.getByTestId("item-badge-top")).toHaveAttribute("data-tool", "saw");
  await expect(page.getByTestId("item-badge-top")).toHaveClass(/step-badge/);
  await expect(item).not.toHaveClass(/is-pulsing|is-current/);

  // a wrong tool held over the item does nothing to it (it is put down, like any drop)
  await dragLikeAPerson(page, "clamp", await middleOf(page, '[data-testid="item-top"] .request-item-art'));
  await expect(item).toHaveAttribute("data-stage", "0");

  // the saw held by its handle, its blade over the item (the pointer up at the handle)
  await dragLikeAPerson(page, "saw", await middleOf(page, '[data-testid="item-top"] .request-item-art'));
  await expect(item).toHaveAttribute("data-stage", "1");
  await expect(page.getByTestId("item-badge-top")).toHaveAttribute("data-tool", "hammer");

  // the hammer's head over the badge
  await dragLikeAPerson(page, "hammer", await middleOf(page, '[data-testid="item-badge-top"]'));
  await expect(item).toHaveAttribute("data-stage", "2");
  await expect(page.getByTestId("item-badge-top")).toHaveCount(0);

  // the toy still builds the same way afterwards
  await buildStation(page, 1);
  await runTest(page, 1);
  const events = await waitForServerEvent(study, (e) => e.type === "commitment_fulfilled");
  expect(ofType(events, "commitment_step").map((e) => e.payload)).toEqual([
    { requestId: "top", stationId: 1, step: 1, toolId: "saw" },
    { requestId: "top", stationId: 1, step: 2, toolId: "hammer" },
  ]);
  expect(ofType(events, "commitment_fulfilled").map((e) => e.payload)).toEqual([{ requestId: "top", stationId: 1 }]);
});

test("Tidying station 1 after the test (drag, close, sweep) gives 4 stored, 0 open, 0 scraps", async ({ page }, testInfo) => {
  const { study } = await openWorkshop(page, testInfo, { config: MODULES_OFF });
  await enterStation(page);
  await buildStation(page, 1);
  await runTest(page, 1);

  // every tool lying on the toy can be grabbed directly: one drag each puts it back
  for (const t of ["saw", "hammer", "clamp", "brush"]) {
    await drag(page, `[data-testid="tool-${t}"]`, '[data-testid="pegboard"]', { y: -60 });
  }
  await expect(page.locator('[data-testid^="tool-"]:not([data-at="hook"])')).toHaveCount(0);
  await page.getByTestId("tin-fasteners").click();
  await page.getByTestId("tin-paint").click();
  // one scrap by hand, the others with sweep strokes along the bench
  await drag(page, '[data-testid="scrap"] >> nth=0', '[data-testid="bin"]');
  const scene = (await page.getByTestId("scene").boundingBox())!;
  const at = (x: number, y: number) => [scene.x + (scene.width * x) / 100, scene.y + (scene.height * y) / 100] as const;
  for (const [x0, x1, y] of [
    [9, 30, 58],
    [9, 30, 61.5],
    [57, 77, 58.5],
    [57, 77, 62],
  ] as const) {
    await page.mouse.move(...at(x0, y));
    await page.mouse.down();
    await page.mouse.move(...at(x1, y), { steps: 14 });
    await page.mouse.up();
  }
  await expect(page.getByTestId("scrap")).toHaveCount(0);
  await leaveStation(page, 1);

  const events = await waitForServerEvent(study, (e) => e.type === "station_enter" && e.payload.stationId === 2);
  expectCleanLog(events);
  const leave = ofType(events, "snapshot").find((e) => e.payload.trigger === "leave")!.payload;
  expect(leave).toMatchObject(ALL_TIDIED);
  const clears = ofType(events, "scrap_clear").map((e) => e.payload);
  expect(clears[0]).toMatchObject({ count: 1, method: "drag" });
  expect(clears.slice(1).every((c) => c.method === "sweep")).toBe(true);
  expect(clears.reduce((n, c) => n + c.count, 0)).toBe(6);
});

/** The tool a press at the middle of `tool` would reach (what is on top there). */
async function toolUnderItsMiddle(page: Page, tool: string): Promise<string | null> {
  const b = (await page.getByTestId(`tool-${tool}`).boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  // a plain-string script: this tsconfig has no DOM types
  return page.evaluate<string | null>(`document.elementFromPoint(${x}, ${y})?.closest("[data-testid]")?.dataset.testid ?? null`);
}

test("A messy bench never slows building: six tools dropped on one spot, each required tool is picked up on the first try", async ({
  page,
}, testInfo) => {
  const { study } = await openWorkshop(page, testInfo, { config: MODULES_OFF });
  await enterStation(page);
  const tools = ["hammer", "screwdriver", "brush", "clamp", "saw", "sanding_block"];
  for (const t of tools) await dragToScene(page, `[data-testid="tool-${t}"]`, { x: 20, y: 60 });
  for (const t of tools) {
    await expect(page.getByTestId(`tool-${t}`)).toHaveAttribute("data-at", "bench");
    expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
  }

  // build with one drag per tool, straight from the pile; each must complete its step at once
  const badge = page.getByTestId("step-badge");
  const use = async (t: string) => {
    expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
    const before = await page.getByTestId("step-badge").getAttribute("data-step");
    await drag(page, `[data-testid="tool-${t}"]`, '[data-testid="toy"]', { y: 60 });
    // used: the step moves on, and the tool rests on the bench beside the toy
    await expect(page.locator(`[data-testid="step-badge"][data-step="${before}"]`)).toHaveCount(0);
    await expect(page.getByTestId(`tool-${t}`)).toHaveAttribute("data-at", "bench");
  };
  await use("saw");
  await expect(page.getByTestId("scrap")).toHaveCount(6);
  // the scraps that sawing put on the bench lie on none of the tools' middles
  for (const t of tools.filter((x) => x !== "saw")) expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
  await page.getByTestId("tin-fasteners").click();
  await use("hammer");
  await use("clamp");
  await page.getByTestId("tin-paint").click();
  await use("brush");
  await expect(badge).toHaveCount(0);
  await page.getByTestId("paint-hull-red").click();
  await page.getByTestId("paint-sail-white").click();
  await runTest(page, 1);
  await leaveStation(page, 1);

  const events = await waitForServerEvent(study, (e) => e.type === "station_enter" && e.payload.stationId === 2);
  expectCleanLog(events);
  // 6 pickups to make the pile, then exactly one per building step, each of the right tool: no missed grabs
  const pickups = ofType(events, "tool_pickup").map((e) => `${e.payload.toolId}<${e.payload.from}`);
  expect(pickups.slice(6)).toEqual(["saw<bench", "hammer<bench", "clamp<bench", "brush<bench"]);
  expect(ofType(events, "step_complete")).toHaveLength(4);
});

test("Sanding with the mouse (PRD §7.2): back and forth over the finished toy; the block then rests beside it", async ({
  page,
}, testInfo) => {
  const { study } = await openWorkshop(page, testInfo, { config: { modules: { ...MODULES_OFF.modules, sanding: true } } });
  await enterStation(page);
  const block = page.getByTestId("tool-sanding_block");
  await expect(block).not.toHaveClass(/sanding-cue/);
  await buildStation(page, 1);
  // the one-time cue, on the sanding block only
  await expect(block).toHaveClass(/sanding-cue--faint/);
  await expect(page.locator(".sanding-cue")).toHaveCount(1);

  const a = (await block.boundingBox())!;
  const toy = (await page.getByTestId("toy").boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
  const y = toy.y + toy.height * 0.7;
  const [left, right] = [toy.x + toy.width * 0.25, toy.x + toy.width * 0.75];
  await page.mouse.move(left, y, { steps: 10 });
  for (let i = 0; i < 12; i++) await page.mouse.move(i % 2 === 0 ? right : left, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(120);

  await expect(block).toHaveAttribute("data-at", "bench");
  const smooth = Number(await page.getByTestId("toy-body").getAttribute("data-smooth"));
  expect(smooth).toBeGreaterThanOrEqual(0.3);
  // 12 passes make 12 strokes, so 2 scraps from sanding beside the 6 from sawing
  await expect(page.getByTestId("scrap")).toHaveCount(8);
  await runTest(page, 1);
  await leaveStation(page, 1);

  const events = await waitForServerEvent(study, (e) => e.type === "station_enter" && e.payload.stationId === 2);
  expectCleanLog(events);
  expect(ofType(events, "sanding_cue").map((e) => e.payload)).toEqual([{ stationId: 1 }]);
  expect(ofType(events, "sanding_stroke").reduce((n, e) => n + e.payload.strokes, 0)).toBe(12);
  const leave = ofType(events, "snapshot").find((e) => e.payload.trigger === "leave")!.payload;
  // sanding stays out of the Orderliness residue: the saw's 6 scraps only, the block not an extra tool;
  // the sanding scraps and the block are reported apart
  expect(leave).toMatchObject({
    scrapsSpawned: 6,
    scrapsRemaining: 6,
    extraToolsOut: 0,
    requiredToolsStored: 0,
    sandingScrapsSpawned: 2,
    sandingScrapsRemaining: 2,
    sandingBlockOut: true,
  });
});

test("Train set (PRD §7.4): it arrives after the wheels step at station 2, can be played with, and is still there at station 3", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { study } = await openWorkshop(page, testInfo, { config: { modules: { ...MODULES_OFF.modules, trainSet: true } } });
  await enterStation(page);
  await buildStation(page, 1);
  await expect(page.getByTestId("trainset-open")).toHaveCount(0);
  await runTest(page, 1);
  await leaveStation(page, 1);
  // station 2: saw, then the wheels
  await drag(page, '[data-testid="tool-saw"]', '[data-testid="toy"]', { y: 60 });
  await expect(page.getByTestId("trainset-open")).toHaveCount(0);
  await page.getByTestId("tin-fasteners").click();
  await drag(page, '[data-testid="tool-screwdriver"]', '[data-testid="toy"]', { x: -40, y: 60 });
  await expect(page.getByTestId("trainset-arrival")).toHaveText("Your train set is here!");
  await page.getByTestId("trainset-open").click();
  const set = page.getByTestId("trainset");
  await expect(set).toBeVisible();
  await page.getByTestId("trainset-drive").click();
  await page.getByTestId("trainset-switch").click();
  await page.getByTestId("trainset-horn").click();
  await page.waitForTimeout(1500); // the train drives round
  await expect(set).toHaveAttribute("data-running", "true");
  await page.getByTestId("trainset-exit").click();
  await expect(set).toHaveCount(0);
  await expect(page.getByTestId("trainset-open")).toBeFocused();
  // the locomotive was waiting where it was left
  await expect(page.getByTestId("step-badge")).toHaveAttribute("data-step", "fit_chimney");
  await drag(page, '[data-testid="tool-hammer"]', '[data-testid="toy"]', { x: 40, y: 60 });
  await page.getByTestId("tin-paint").click();
  await drag(page, '[data-testid="tool-brush"]', '[data-testid="toy"]', { y: 70 });
  await page.getByTestId("paint-body-green").click();
  await page.getByTestId("paint-cab-red").click();
  await runTest(page, 2);
  await leaveStation(page, 2);
  // station 3: the train set is still there (its stops and route kept), without the delivery text
  await expect(page.getByTestId("trainset-arrival")).toHaveCount(0);
  await page.getByTestId("trainset-open").click();
  await expect(page.getByTestId("trainset")).toHaveAttribute("data-route", "branch");
  await page.getByTestId("trainset-exit").click();

  const events = await waitForServerEvent(study, (e) => e.type === "trainset_exit" && e.payload.stationId === 3);
  expectCleanLog(events);
  const wheels = ofType(events, "step_complete").find((e) => e.payload.step === "attach_wheels")!;
  expect(ofType(events, "trainset_arrive").map((e) => e.seq)).toEqual([wheels.seq + 1]);
  expect(ofType(events, "trainset_enter").map((e) => e.payload.stationId)).toEqual([2, 3]);
  expect(ofType(events, "trainset_action").map((e) => e.payload.action)).toEqual(["go", "switch", "horn"]);
  const exits = ofType(events, "trainset_exit");
  expect(exits[0]!.payload.ms).toBeGreaterThanOrEqual(1500);
  expect(exits[0]!.payload.activeMs).toBeLessThanOrEqual(exits[0]!.payload.ms);
});

test("Planning aids (PRD §7.3): at station 3 only; the roof waits for the ridge piece without a word, and goes on once it is fetched", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { study } = await openWorkshop(page, testInfo, { config: { modules: { ...MODULES_OFF.modules, planningAids: true } } });
  await enterStation(page);
  for (const id of [1, 2] as const) {
    await expect(page.getByTestId("aid-open-blueprint")).toHaveCount(0);
    await expect(page.getByTestId("ridge")).toHaveCount(0);
    await buildStation(page, id);
    await runTest(page, id);
    await leaveStation(page, id);
  }
  // station 3: both aids, plain buttons; the ridge piece on its sill
  await expect(page.getByTestId("ridge")).toHaveAttribute("data-at", "sill");
  for (const aid of ["blueprint", "checklist"] as const) {
    await page.getByTestId(`aid-open-${aid}`).click();
    await expect(page.getByTestId(`aid-${aid}`)).toBeVisible();
    expect(
      await new AxeBuilder({ page })
        .withTags(WCAG)
        .analyze()
        .then((r) => r.violations),
    ).toEqual([]);
    await page.getByTestId("aid-close").click();
    await expect(page.getByTestId(`aid-open-${aid}`)).toBeFocused();
  }
  // saw and walls without the ridge piece; the roof then waits for it
  await drag(page, '[data-testid="tool-saw"]', '[data-testid="toy"]', { y: 60 });
  await drag(page, '[data-testid="tool-clamp"]', '[data-testid="toy"]', { x: -40, y: 60 });
  await page.getByTestId("tin-fasteners").click();
  // the visible words (dnd-kit's screen-reader announcements aside)
  const words = async () =>
    (await page.getByTestId("station").innerText())
      .split("\n")
      .filter((l) => !l.startsWith("Draggable item"))
      .join("\n");
  const text = await words();
  await drag(page, '[data-testid="tool-hammer"]', '[data-testid="toy"]', { x: 40, y: 60 });
  await expect(page.getByTestId("step-badge")).toHaveAttribute("data-step", "fit_roof");
  await expect(page.locator(".badge-ridge")).toHaveCount(1);
  await expect(page.getByTestId("ridge")).toHaveClass(/is-pulsing/);
  expect(await words()).toBe(text); // no words
  await dragToScene(page, '[data-testid="ridge"]', { x: 20, y: 58 });
  await expect(page.getByTestId("ridge")).toHaveAttribute("data-at", "bench");
  await drag(page, '[data-testid="tool-hammer"]', '[data-testid="toy"]', { x: 40, y: 60 });
  await expect(page.getByTestId("step-badge")).toHaveAttribute("data-step", "paint");
  await expect(page.getByTestId("ridge")).toHaveCount(0);
  await page.getByTestId("tin-paint").click();
  await drag(page, '[data-testid="tool-brush"]', '[data-testid="toy"]', { y: 70 });
  const birdhouse = projectForStation(3);
  for (const [i, part] of birdhouse.paintParts.entries()) {
    await page.getByTestId(`paint-${part.id}-${birdhouse.colors[i]!.id}`).click();
  }
  await runTest(page, 3);
  await leaveStation(page, 3);
  await finishFestival(page);

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "planning_aid_open").map((e) => e.payload)).toEqual([
    { aid: "blueprint", stationId: 3 },
    { aid: "checklist", stationId: 3 },
  ]);
  expect(ofType(events, "planning_aid_close")).toHaveLength(2);
  const walls = ofType(events, "step_complete").find((e) => e.payload.step === "assemble_walls")!;
  const moves = ofType(events, "ridge_move");
  expect(moves.map((e) => e.payload)).toEqual([{ stationId: 3, from: "sill", to: "bench" }]);
  expect(moves[0]!.seq).toBeGreaterThan(walls.seq);
});
