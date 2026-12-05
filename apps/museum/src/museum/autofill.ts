export interface FillStep {
  slot: number;
  artworkId: string;
}

/**
 * PRD §7.6. Fill empty slots (left to right) first with favorites not yet displayed, in the
 * participant's archive order, then with the remaining artworks in archive order.
 * Deterministic given the archive order; never reads anything else.
 */
export function computeAutofill(
  wall: readonly (string | null)[],
  favorites: ReadonlySet<string>,
  order: readonly string[],
): FillStep[] {
  const displayed = new Set(wall.filter((x): x is string => x !== null));
  const candidates = [
    ...order.filter((id) => favorites.has(id) && !displayed.has(id)),
    ...order.filter((id) => !favorites.has(id) && !displayed.has(id)),
  ];
  const steps: FillStep[] = [];
  let next = 0;
  wall.forEach((cur, slot) => {
    if (cur !== null) return;
    const id = candidates[next++];
    if (id !== undefined) steps.push({ slot, artworkId: id });
  });
  return steps;
}
