/** A side of the board. */
export type Side = 'white' | 'black';

/** The other side of the board. */
export const otherSide = (side: Side): Side =>
  side === 'white' ? 'black' : 'white';
