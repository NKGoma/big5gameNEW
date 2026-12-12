import type { Tin, ToolId } from "@little-worlds/schema";
import { RidgeArt } from "../art/PropArt.tsx";
import { ToolArt } from "../art/ToolArt.tsx";

/**
 * The next step of something being built: what it needs next (the ridge piece, a tin, the tool).
 * The same plain badge for the toy and for a requested item: it says how to build, never asks to
 * build (no pulse, no glow, no counter; GUARDRAILS workshop 1, 8). Decorative: the thing it belongs
 * to carries the same information in its accessible label.
 */
export function StepBadge({
  tool,
  tin = null,
  ridge = false,
  variant,
  testId,
  step,
}: {
  tool: ToolId;
  tin?: Tin | null;
  ridge?: boolean;
  variant: "toy" | "item";
  testId?: string;
  step?: string;
}) {
  return (
    <span
      className={`step-badge step-badge--${variant}`}
      data-testid={testId}
      data-step={step}
      data-tool={tool}
      aria-hidden="true"
    >
      {ridge && (
        <span className="badge-ridge">
          <RidgeArt />
        </span>
      )}
      {tin && <span className={`badge-tin badge-tin--${tin}`} />}
      <span className="badge-tool">
        <ToolArt tool={tool} />
      </span>
    </span>
  );
}
