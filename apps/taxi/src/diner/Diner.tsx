import { useEffect } from "react";
import { useStore } from "zustand";
import { Cover } from "../art/Cover.tsx";
import { DishPicture } from "../art/Dish.tsx";
import { PuzzleBox } from "../art/PuzzleBox.tsx";
import { COPY } from "../copy.ts";
import { DINER_DATA, NEWSPAPER } from "../data.ts";
import { Choice, useScreenFocus } from "../ui/Choice.tsx";
import type { BoxKind, DinerBreak } from "./break.ts";

const dishName = (id: string) => DINER_DATA.dishes.find((d) => d.id === id)!.name;
const SIDES = ["left", "right"] as const;

/** The Blue Kettle: one thing on the counter at a time (PRD §4.4). Nobody comments on a choice. */
export function Diner({ at, onLeave }: { at: DinerBreak; onLeave: () => void }) {
  const s = useStore(at.store);
  useEffect(() => () => at.close(), [at]);
  return (
    <div className="overlay diner" data-testid="diner" data-screen={s.screen} data-break={at.n}>
      <section className="counter" aria-label={DINER_DATA.name}>
        <header className="awning">
          <span>{DINER_DATA.name}</span>
        </header>
        <div className="counter-body" key={s.screen}>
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
          {s.screen === "done" && <Done onLeave={onLeave} />}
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

function Done({ onLeave }: { onLeave: () => void }) {
  const ref = useScreenFocus<HTMLButtonElement>();
  return (
    <div className="choice" data-testid="break-done">
      <button ref={ref} type="button" className="btn btn--primary btn--large" onClick={onLeave}>
        {COPY.backToWork}
      </button>
    </div>
  );
}
