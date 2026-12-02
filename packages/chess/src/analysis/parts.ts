/**
 * How a game's positions are shared between engines running side by side
 * (R-290): contiguous parts, the same on every device, so each engine walks
 * its part forward as one engine walked the whole game.
 */

/** Positions `start` up to, not including, `end`. */
export interface PartRange {
  readonly start: number;
  readonly end: number;
}

const isCount = (n: number): boolean => Number.isInteger(n) && n >= 0;

/**
 * The contiguous ranges of `count` positions in `parts` near-equal parts:
 * sizes differ by at most one, the larger ones first. Fewer positions than
 * parts give one part per position; no position gives no part.
 */
export function splitIntoParts(count: number, parts: number): PartRange[] {
  if (!isCount(count) || !isCount(parts) || parts === 0)
    throw new RangeError(
      `${String(count)} positions in ${String(parts)} parts`,
    );
  const used = Math.min(count, parts);
  const size = Math.floor(count / Math.max(1, used));
  const larger = count - size * used;
  const ranges: PartRange[] = [];
  let start = 0;
  for (let part = 0; part < used; part++) {
    const end = start + size + (part < larger ? 1 : 0);
    ranges.push({ start, end });
    start = end;
  }
  return ranges;
}
