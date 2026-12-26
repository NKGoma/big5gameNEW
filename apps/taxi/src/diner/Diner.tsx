import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { Cover } from "../art/Cover.tsx";
import { CoffeePicture, PastimePicture, SeatPicture, VoucherPicture } from "../art/DinerThings.tsx";
import { DishPicture } from "../art/Dish.tsx";
import { PuzzleBox } from "../art/PuzzleBox.tsx";
import { COPY } from "../copy.ts";
import { DINER_DATA, NEWSPAPER } from "../data.ts";
import { Choice, useScreenFocus } from "../ui/Choice.tsx";
import { LOGBOOK_FIELDS, type BoxKind, type DinerBreak, type Seat } from "./break.ts";
import { PinballMachine } from "./PinballMachine.tsx";

const dishName = (id: string) => DINER_DATA.dishes.find((d) => d.id === id)!.name;
const SIDES = ["left", "right"] as const;

/** What the logbook asks to confirm: plain facts of the shift. */
export type LogbookPage = readonly { label: string; value: string }[];

/** The Blue Kettle: one thing on the counter at a time (PRD §4.4). Nobody comments on a choice. */
export function Diner({ at, page, seed = 1 }: { at: DinerBreak; page: LogbookPage; seed?: number }) {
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
          {s.screen === "coffee" && <Coffee at={at} />}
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
    tag: (id === at.data.newDish) === (at.dishHighlight === "new") ? COPY.todaysPick : undefined,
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
  return (
    <div className="paper" data-testid="paper" data-picked={picked ?? ""}>
      <h2 ref={heading} tabIndex={-1} className="paper-name">
        {NEWSPAPER.name}
      </h2>
      <div className="paper-pages">
        {SIDES.map((side) => {
          const kind = at.pages[side];
          const open = page === kind;
          const { headline, text } = at.data.paper[kind];
          return (
            <article key={side} className="paper-page" data-testid={`page-${kind}`} data-open={open} data-side={side}>
              <h3>{headline}</h3>
              {open ? (
                <p>{text}</p>
              ) : (
                <button type="button" className="paper-turn" onClick={() => at.turnPage(kind)}>
                  <span className="paper-lines" aria-hidden="true" />
                  {COPY.paperTurn}
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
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

/** Done early: a coffee with the page picked before, until the last half minute. Nothing here is logged. */
function Coffee({ at }: { at: DinerBreak }) {
  const { read } = useStore(at.store);
  return (
    <div className="choice coffee" data-testid="coffee">
      <CoffeePicture />
      <p className="counter-line" role="status">
        {COPY.coffee}
      </p>
      {read && (
        <article className="paper">
          <h3>{at.data.paper[read].headline}</h3>
          <p>{at.data.paper[read].text}</p>
        </article>
      )}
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

/** The clock over the counter: one round is the whole break. */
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

/** The last half minute (v2 PRD §6.1): the logbook and the pinball machine, side by side, both open to everyone. */
function Closing({ at, page, seed }: { at: DinerBreak; page: LogbookPage; seed: number }) {
  const { pastime, fields, writing } = useStore(at.store);
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="choice closing" data-testid="closing" data-pastime={pastime ?? ""} data-fields={fields}>
      <h2 ref={heading} tabIndex={-1}>
        {COPY.closingPrompt}
      </h2>
      <div className="choice-cards">
        {SIDES.map((side) => {
          const what = at.pastimes[side];
          return (
            <section key={what} className="option pastime" data-testid={`pastime-${what}`} data-side={side}>
              {pastime !== what ? (
                <>
                  <PastimePicture of={what} />
                  <button type="button" className="btn btn--primary" onClick={() => at.take(what)}>
                    {what === "logbook" ? COPY.logbookTake : COPY.pinballTake}
                  </button>
                </>
              ) : what === "pinball" ? (
                <PinballMachine seed={seed + at.n} onBump={at.bump} />
              ) : (
                <div className="logbook">
                  <h3>{COPY.logbook}</h3>
                  <ol>
                    {page.slice(0, LOGBOOK_FIELDS).map((f, i) => (
                      <li key={f.label} data-done={i < fields}>
                        <span>
                          {f.label}: <b>{f.value}</b>
                        </span>
                        {i < fields ? (
                          <span className="logbook-tick" aria-label={COPY.confirmed} role="img">
                            ✓
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn"
                            aria-disabled={i > fields || writing}
                            onClick={() => i === fields && at.write()}
                          >
                            {i === fields && writing ? COPY.writing : COPY.confirm}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                  <p role="status">{fields === LOGBOOK_FIELDS ? COPY.logbookFull : ""}</p>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
