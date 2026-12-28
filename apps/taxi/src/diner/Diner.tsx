import { useEffect, useRef, type MouseEvent } from "react";
import { useStore } from "zustand";
import { Cover } from "../art/Cover.tsx";
import { PastimePicture, SeatPicture, VoucherPicture } from "../art/DinerThings.tsx";
import { DishPicture } from "../art/Dish.tsx";
import { PuzzleBox } from "../art/PuzzleBox.tsx";
import type { RobinSettings } from "@little-worlds/schema";
import { COPY } from "../copy.ts";
import { DINER_DATA, NEWSPAPER } from "../data.ts";
import { Choice, useScreenFocus } from "../ui/Choice.tsx";
import { twoOptions, type BoxKind, type DinerBreak, type LogbookPlan, type PaperTarget, type Seat } from "./break.ts";
import type { LogbookPage } from "./logbook.ts";
import { LogbookFields } from "./LogbookPages.tsx";
import { PinballMachine } from "./PinballMachine.tsx";
import type { OptionOrder } from "../robin/rules.ts";
import { RobinInstalled, RobinSettingsAgain, RobinSetup } from "../robin/Setup.tsx";

const dishName = (id: string) => DINER_DATA.dishes.find((d) => d.id === id)!.name;
const SIDES = ["left", "right"] as const;

/** The Blue Kettle: one thing on the counter at a time (PRD §4.4). Nobody comments on a choice. */
export function Diner({
  at,
  page,
  seed = 1,
  robin,
}: {
  at: DinerBreak;
  page: LogbookPage;
  seed?: number;
  robin?: { order: OptionOrder; settings: RobinSettings | null };
}) {
  const s = useStore(at.store);
  useEffect(() => () => at.close(), [at]);
  return (
    <div className="overlay diner" data-testid="diner" data-screen={s.screen} data-break={at.n} data-seat={s.seat ?? ""}>
      <section className="counter" aria-label={DINER_DATA.name}>
        <header className="awning">
          <span>{DINER_DATA.name}</span>
          <WallClock at={at} />
        </header>
        <div className="counter-body" key={s.screen}>
          {s.screen === "seat" && <SeatChoice at={at} />}
          {s.screen === "voucher" && <Voucher at={at} />}
          {s.screen === "reply" && (
            <div className="choice" data-testid="voucher-reply">
              <VoucherPicture />
              <p className="counter-line" role="status">
                {COPY.voucherReply[s.voucher!]}
              </p>
            </div>
          )}
          {s.screen === "meal" && <Meal at={at} />}
          {s.screen === "dish" && <Dish at={at} />}
          {s.screen === "eating" && (
            <div className="eating" data-testid="eating" role="status" aria-label={dishName(s.dish!)}>
              <div className="eating-plate">
                <DishPicture dish={s.dish!} />
              </div>
              <p>{dishName(s.dish!)}</p>
            </div>
          )}
          {s.screen === "jukebox" && <Jukebox at={at} picked={s.picked} />}
          {s.screen === "paper" && <Paper at={at} />}
          {s.screen === "reading" && <Reading at={at} />}
          {s.screen === "boxes" && <Boxes at={at} />}
          {s.screen === "puzzle" && <Puzzle at={at} />}
          {s.screen === "opened" && (
            <div className="puzzle" data-testid="opened">
              <PuzzleBox type={at.data.boxes!.type} spec={at.data.boxes![s.box!]} cells={s.cells} open />
              <p className="counter-line" role="status">
                {COPY.opened}
              </p>
            </div>
          )}
          {s.screen === "robin_install" && <RobinInstalled at={at} />}
          {s.screen === "robin_setup" && robin && <RobinSetup at={at} order={robin.order} />}
          {s.screen === "robin_settings" && robin?.settings && (
            <RobinSettingsAgain at={at} order={robin.order} now={robin.settings} />
          )}
          {s.screen === "closing" && <Closing at={at} page={page} seed={seed} />}
        </div>
      </section>
    </div>
  );
}

function Meal({ at }: { at: DinerBreak }) {
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="choice" data-testid="meal">
      <h2 ref={heading} tabIndex={-1}>
        {COPY.meal} {dishName(DINER_DATA.firstDish)}.
      </h2>
      <DishPicture dish={DINER_DATA.firstDish} />
      <button type="button" className="btn btn--primary btn--large" onClick={at.eatMeal}>
        {COPY.eat}
      </button>
    </div>
  );
}

function Dish({ at }: { at: DinerBreak }) {
  const option = (id: string) => ({
    id,
    label: dishName(id),
    picture: <DishPicture dish={id} />,
  });
  const { left, right } = at.dishes!;
  return (
    <Choice
      prompt={COPY.dishPrompt}
      options={{ left: option(left), right: option(right) }}
      onChoose={(id) => at.chooseDish(id)}
      testId="dish"
    />
  );
}

function Jukebox({ at, picked }: { at: DinerBreak; picked: string | null }) {
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="choice" data-testid="jukebox">
      <h2 ref={heading} tabIndex={-1}>
        {COPY.jukeboxPrompt}
      </h2>
      <div className="choice-cards">
        {SIDES.map((side) => {
          const kind = at.songs[side];
          const song = at.data.jukebox[kind];
          const queued = at.preset === kind;
          return (
            <div key={side} className="option song" data-testid={`song-${kind}`} data-side={side} data-picked={picked === kind}>
              {queued && <span className="option-tag">{COPY.queued}</span>}
              <Cover sign={song.cover} />
              <span className="option-label">
                {song.title}
                <small>{song.artist}</small>
              </span>
              <button
                type="button"
                className="btn btn--primary"
                aria-disabled={picked !== null}
                onClick={() => at.chooseSong(kind)}
              >
                {queued ? COPY.keep : COPY.change}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Paper({ at }: { at: DinerBreak }) {
  const { page, picked } = useStore(at.store);
  const heading = useScreenFocus<HTMLHeadingElement>();
  /** Seen before the click does anything: `detail` is 0 when a key pressed the button. */
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    const target = (el.closest<HTMLElement>("[data-click]")?.dataset.click ?? "elsewhere") as PaperTarget;
    const on = el.closest<HTMLElement>("[data-kind]")?.dataset.kind as "light" | "ideas" | undefined;
    at.clickPaper(target, on ?? null, e.detail === 0 ? "key" : "pointer");
  };
  return (
    <div className="paper" data-testid="paper" data-picked={picked ?? ""} onClickCapture={onClick}>
      <h2 ref={heading} tabIndex={-1} className="paper-name">
        {NEWSPAPER.name}
      </h2>
      <div className="paper-pages">
        {SIDES.map((side) => {
          const kind = at.pages[side];
          const open = page === kind;
          const { headline, text } = at.data.paper[kind];
          return (
            <article
              key={side}
              className="paper-page"
              data-testid={`page-${kind}`}
              data-kind={kind}
              data-open={open}
              data-side={side}
            >
              <h3 data-click="headline">{headline}</h3>
              {open ? (
                <p data-click="text">{text}</p>
              ) : (
                <button type="button" className="paper-turn" data-click="turn" onClick={() => at.turnPage(kind)}>
                  <span className="paper-lines" aria-hidden="true" />
                  {COPY.paperTurn}
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
                data-click="read"
                aria-disabled={picked !== null}
                onClick={() => at.choosePage(kind)}
              >
                {COPY.paperRead}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/** The boxes as they lie on the counter, the same for everyone. */
const LOOK = {
  rotation: { simple: [1, 3], intricate: [1, 3, 5, 1] },
  slider: { simple: [1, 0, 3, 2], intricate: [1, 2, 3, 4, 0, 6, 7, 5, 8] },
  sequence: { simple: [0, 1, 0, 1, 2, 2], intricate: [0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 1, 1] },
} as const;

function Boxes({ at }: { at: DinerBreak }) {
  const { type } = at.data.boxes!;
  const option = (id: BoxKind) => ({
    id,
    label: COPY.box[type][id],
    picture: <PuzzleBox type={type} spec={at.data.boxes![id]} cells={LOOK[type][id]} />,
  });
  const { left, right } = at.boxes!;
  return (
    <Choice
      prompt={COPY.boxesPrompt}
      options={{ left: option(left), right: option(right) }}
      onChoose={(id) => at.chooseBox(id)}
      testId="boxes"
    />
  );
}

function Puzzle({ at }: { at: DinerBreak }) {
  const { cells, box } = useStore(at.store);
  const { type } = at.data.boxes!;
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="puzzle" data-testid="puzzle">
      <h2 ref={heading} tabIndex={-1} className="counter-line">
        {COPY.boxHelp[type]}
      </h2>
      <PuzzleBox type={type} spec={at.data.boxes![box!]} cells={cells} onPress={at.press} />
      <button type="button" className="btn btn--quiet" onClick={at.putDown}>
        {COPY.putDown}
      </button>
    </div>
  );
}

/** The page that was picked, for as long as the player reads (at most until the items' time is over). */
function Reading({ at }: { at: DinerBreak }) {
  const { read } = useStore(at.store);
  const heading = useScreenFocus<HTMLHeadingElement>();
  const { headline, text } = at.data.paper[read!];
  return (
    <div className="choice reading" data-testid="reading">
      <article className="paper">
        <h2 ref={heading} tabIndex={-1}>
          {headline}
        </h2>
        <p>{text}</p>
      </article>
      <button type="button" className="btn btn--primary" onClick={at.putPaperDown}>
        {COPY.paperDown}
      </button>
    </div>
  );
}

function SeatChoice({ at }: { at: DinerBreak }) {
  const option = (id: Seat) => ({ id, label: COPY.seat[id], picture: <SeatPicture seat={id} /> });
  const { left, right } = at.seats;
  return (
    <Choice
      prompt={COPY.seatPrompt}
      options={{ left: option(left), right: option(right) }}
      onChoose={(id) => at.chooseSeat(id)}
      testId="seat"
    />
  );
}

function Voucher({ at }: { at: DinerBreak }) {
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="choice" data-testid="voucher">
      <VoucherPicture />
      <h2 ref={heading} tabIndex={-1}>
        <small>{COPY.voucherWho}</small>
        {COPY.voucherPrompt}
      </h2>
      <div className="answers">
        {SIDES.map((side) => (
          <button
            key={side}
            type="button"
            className="btn btn--primary btn--large"
            data-testid={`voucher-${at.vouchers[side]}`}
            onClick={() => at.answerVoucher(at.vouchers[side])}
          >
            {COPY.voucher[at.vouchers[side]]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The clock over the counter: one round is the whole break at its longest; the last part always brings it round. */
function WallClock({ at }: { at: DinerBreak }) {
  const hand = useRef<SVGPathElement>(null);
  useEffect(() => {
    const move = () => hand.current?.setAttribute("transform", `rotate(${Math.round(360 * at.passed())} 24 24)`);
    move();
    const id = setInterval(move, 250);
    return () => clearInterval(id);
  }, [at]);
  return (
    <svg className="wall-clock" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill="#fffaf0" stroke="#2f5f8c" strokeWidth="4" />
      <path d="M24 8 V12 M40 24 H36 M24 40 V36 M8 24 H12" stroke="#3a3541" strokeWidth="2.5" strokeLinecap="round" />
      <path ref={hand} d="M24 25 V11" stroke="#d9604c" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The last part of the break (v3 PRD §2), one or the other: this break's logbook page now, and the pinball
 * machine stays closed; or pinball now, and the page at the end of the shift.
 */
function Closing({ at, page, seed }: { at: DinerBreak; page: LogbookPage; seed: number }) {
  const { plan, fields, writing } = useStore(at.store);
  const heading = useScreenFocus<HTMLHeadingElement>();
  const option = (id: LogbookPlan) => ({
    id,
    label: COPY.logbookWhen[id],
    picture: <PastimePicture of={id === "now" ? "logbook" : "pinball"} />,
  });
  if (plan === null)
    return (
      <Choice
        prompt={COPY.logbookPrompt}
        options={twoOptions(at.plans, option)}
        onChoose={(id) => at.planLogbook(id)}
        testId="logbook-when"
      />
    );
  return (
    <div className="choice closing" data-testid="closing" data-plan={plan} data-fields={fields}>
      <h2 ref={heading} tabIndex={-1}>
        {COPY.closingPrompt}
      </h2>
      <section className="option pastime" data-testid={`pastime-${plan === "now" ? "logbook" : "pinball"}`}>
        {plan === "now" ? (
          <LogbookFields page={page} fields={fields} writing={writing} onWrite={at.write} />
        ) : (
          <PinballMachine seed={seed + at.n} onBump={at.bump} />
        )}
      </section>
    </div>
  );
}
