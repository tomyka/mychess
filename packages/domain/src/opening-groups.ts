/**
 * My repertoires' opening groups (R-257 to R-259, #418): a section's cards
 * under their opening (the family R-258 names), the openings in English
 * order (R-160), those with none last; within a group the cards keep the
 * order they came in (R-207, R-145, R-247).
 */

/** Something grouped by its opening; null when none is named. */
interface WithOpening {
  readonly opening: string | null;
}

/** One opening's cards; `opening` null is the "Other" group. */
export interface OpeningGroup<T> {
  readonly opening: string | null;
  readonly items: readonly T[];
}

/** Openings in English order, no opening ("Other") last. */
const byOpening = (a: string | null, b: string | null): number => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, 'en');
};

/** `items` grouped by opening, in R-259's order. */
export function openingGroups<T extends WithOpening>(
  items: readonly T[],
): OpeningGroup<T>[] {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const group = groups.get(item.opening);
    if (group === undefined) groups.set(item.opening, [item]);
    else group.push(item);
  }
  return [...groups]
    .map(([opening, grouped]) => ({ opening, items: grouped }))
    .toSorted((a, b) => byOpening(a.opening, b.opening));
}
