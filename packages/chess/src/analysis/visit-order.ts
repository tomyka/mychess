/**
 * The order the engines take a game's positions (spec: live advantage bar):
 * the plies of a game of `count` positions nearest `from` first, the later
 * ply first on a tie so stepping forward finds the next bar ready. `skip`
 * leaves out plies already evaluated or taken.
 */
export function visitOrder(
  count: number,
  from: number,
  skip: (ply: number) => boolean,
): number[] {
  const centre = Math.min(Math.max(from, 0), Math.max(count - 1, 0));
  const plies: number[] = [];
  for (let ply = 0; ply < count; ply++) if (!skip(ply)) plies.push(ply);
  return plies.sort(
    (a, b) => Math.abs(a - centre) - Math.abs(b - centre) || b - a,
  );
}
