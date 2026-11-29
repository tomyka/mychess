// What a repertoire page needs to count the new moves learning one chapter
// or line would teach today (R-206), sent by the server as plain data; the
// count itself is chess's learn plan, over this repertoire alone, within
// the Allowance.
import {
  allowanceOf,
  type LearnDay,
  type LearnFocus,
  type RepertoireGraph,
} from '@mychess/chess';

/** The player's learning of one repertoire, as its page counts it. */
export interface LearnScope {
  /** This repertoire's own moves the player already tracks (R-181). */
  readonly tracked: readonly string[];
  /** Moves learned today in this repertoire (R-238). */
  readonly learnedToday: number;
  /** This repertoire's new moves a day: its own number, else the default (R-238). */
  readonly newPerDay: number;
}

/**
 * The learn day of one repertoire, its whole or one chapter or line of it.
 * Built from the page's LearnScope, this repertoire's learning alone: the
 * page has no whole training day, and a LearnDay needs no Reviews.
 */
export function learnDayOf(
  repertoireId: string,
  graph: RepertoireGraph,
  scope: LearnScope,
  focus?: Omit<LearnFocus, 'repertoireId'>,
): LearnDay {
  return {
    repertoires: [{ id: repertoireId, graph, active: true }],
    tracked: new Set(scope.tracked),
    allowance: allowanceOf({
      newPerDay: scope.newPerDay,
      taught: [[repertoireId, scope.learnedToday]],
    }),
    ...(focus === undefined ? {} : { focus: { repertoireId, ...focus } }),
  };
}
