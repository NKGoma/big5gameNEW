import { createContext, useContext } from "react";

/**
 * A station shown but no longer (or not yet) playable: the one being walked away from and the
 * one being walked to (PRD §4). Frozen scenes are inert and hidden from assistive technology,
 * and carry no test ids, so only the live station can be found or used.
 */
export const FrozenContext = createContext(false);

/** `data-testid` for live scenes only. */
export function useTestId(): (id: string) => string | undefined {
  const frozen = useContext(FrozenContext);
  return (id) => (frozen ? undefined : id);
}
