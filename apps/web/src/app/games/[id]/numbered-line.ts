/** The number of the move of `ply` (counted from 1), as "3". */
const moveNumber = (ply: number): string => String(Math.ceil(ply / 2));

/**
 * Moves numbered as the move list numbers them (R-268): White's with its
 * number ("4. Qf3"), Black's alone, except a line starting with Black,
 * which says so ("3... g6"). `startPly` is the first move's ply, counted
 * from 1. Only the first `max` moves are written, with no mark of the
 * rest: an engine line is its first moves, not a whole variation (#473).
 */
export function numberedLine(
  startPly: number,
  sans: readonly string[],
  max: number,
): string {
  return sans
    .slice(0, max)
    .map((san, i) => {
      const ply = startPly + i;
      if (ply % 2 === 1) return `${moveNumber(ply)}. ${san}`;
      return i === 0 ? `${moveNumber(ply)}... ${san}` : san;
    })
    .join(' ');
}
