import { useEffect } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { useScreenFocus } from "../ui/Choice.tsx";
import { LOGBOOK_FIELDS, type EndLogbook, type LogbookPage } from "./logbook.ts";

/** One page of the logbook: the same in a break and at the end of the shift. */
export function LogbookFields({
  page,
  fields,
  writing,
  onWrite,
}: {
  page: LogbookPage;
  fields: number;
  writing: boolean;
  onWrite: () => void;
}) {
  return (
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
                onClick={() => i === fields && onWrite()}
              >
                {i === fields && writing ? COPY.writing : COPY.confirm}
              </button>
            )}
          </li>
        ))}
      </ol>
      <p role="status">{fields === LOGBOOK_FIELDS ? COPY.logbookFull : ""}</p>
    </div>
  );
}

/** After the last break: the pages that are still open, one at a time. */
export function LogbookEnd({ book }: { book: EndLogbook }) {
  const { index, fields, writing } = useStore(book.store);
  const heading = useScreenFocus<HTMLHeadingElement>();
  useEffect(() => () => book.close(), [book]);
  return (
    <div className="overlay" data-testid="logbook-end" data-page={index + 1} data-fields={fields}>
      <div className="card center logbook-end">
        <h2 ref={heading} tabIndex={-1}>
          {COPY.logbookEnd}
        </h2>
        <p>{COPY.logbookPageOf(index + 1, book.entries.length)}</p>
        <LogbookFields page={book.entries[index]!.page} fields={fields} writing={writing} onWrite={book.write} />
      </div>
    </div>
  );
}
