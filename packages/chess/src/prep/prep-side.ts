/**
 * Which of the opponent's found games a Pre-game prep reads (R-326): the
 * opponent is the searched player, so a game where they had one colour is
 * one the Player meets with the other. Free of the opening table, so the
 * browser may use it.
 */
import { otherSide, type Side } from '../side';

/** The most taxonomy entries one prep check's address carries (R-326). */
export const PREP_ENTRIES_MAX = 50;

/** The side the Player plays in a game where the opponent had `colour`. */
export const facedSide = (colour: Side): Side => otherSide(colour);

/**
 * The side a prep starts on: the one the opponent has more found games
 * against, each game given by the opponent's `colour` in it; White on a
 * tie or with no games.
 */
export function prepSide(colours: readonly Side[]): Side {
  const black = colours.filter((colour) => facedSide(colour) === 'black');
  return black.length > colours.length - black.length ? 'black' : 'white';
}

/** The games of `games` the Player of `side` meets: the opponent had the other colour. */
export const gamesAgainst = <G extends { readonly colour: Side }>(
  games: readonly G[],
  side: Side,
): G[] => games.filter((game) => facedSide(game.colour) === side);
