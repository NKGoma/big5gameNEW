import type { PlanningAid } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { RidgeArt } from "../../art/PropArt.tsx";
import { ToolArt } from "../../art/ToolArt.tsx";
import { ToyArt } from "../../art/ToyArt.tsx";
import { projectForStation, TOOL_LABELS } from "../../projects/projects.ts";
import type { RequestDef } from "../commitments/requests.ts";
import { PLAN_STEPS, type PlanningStore } from "./store.ts";

const BIRDHOUSE = projectForStation(3);
const UNPAINTED = Object.fromEntries(BIRDHOUSE.paintParts.map((p) => [p.id, null]));

/**
 * A planning aid (PRD §7.3), opened from station 3's bar. The checklist is deliberately plain:
 * the steps and the open requests as text. The blueprint shows the same steps as drawings. The
 * steps are the same in both, so they differ mainly in how interesting they are to look at.
 */
export function AidView({
  aid,
  store,
  openItems,
  onClose,
}: {
  aid: PlanningAid;
  store: PlanningStore;
  /** Accepted requests not made yet (commitments module), for the checklist. */
  openItems: readonly RequestDef[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const title = aid === "blueprint" ? "Blueprint" : "Checklist";
  return (
    <section
      ref={ref}
      className={`aid aid--${aid}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      data-testid={`aid-${aid}`}
    >
      <div className="aid-sheet">
        {aid === "checklist" ? (
          <>
            <h2 className="aid-title">Birdhouse</h2>
            <ol className="aid-list">
              {PLAN_STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            {openItems.length > 0 && (
              <>
                <h2 className="aid-title">Requests</h2>
                <ul className="aid-list">
                  {openItems.map((r) => (
                    <li key={r.id}>
                      {r.item}: {r.steps.map((s) => TOOL_LABELS[s.tool].toLowerCase()).join(", then ")}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <ol className="blueprint" aria-label="Birdhouse">
            {PLAN_STEPS.map((s, i) => (
              <li key={s} className="blueprint-step">
                <span className="blueprint-num" aria-hidden="true">
                  {i + 1}
                </span>
                <span className={`blueprint-art ${i === 0 ? "blueprint-art--ridge" : ""}`} aria-hidden="true">
                  {i === 0 ? <RidgeArt /> : <ToyArt project={BIRDHOUSE} stage={i} paint={UNPAINTED} />}
                </span>
                <span className="blueprint-tool" aria-hidden="true">
                  {i > 0 && <ToolArt tool={BIRDHOUSE.steps[i - 1]!.tool} />}
                </span>
                <span className="blueprint-caption">{s}</span>
              </li>
            ))}
          </ol>
        )}
        <button
          type="button"
          className="btn aid-close"
          data-testid="aid-close"
          onClick={() => {
            flushSync(() => store.getState().close());
            onClose();
          }}
        >
          Close
        </button>
      </div>
    </section>
  );
}
