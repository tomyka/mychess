// The line replayed when a Review item loads (R-308, #489): the board
// starts from the line's root and plays its moves one after another, about
// 0.3 s apart, up to the asked position, where it waits for the player's
// move. An item chained after a right answer has none: the opponent's reply
// slides in as before (R-143). How it is shown, not what is asked: the
// session (chess) is unchanged by it.
import type { ReviewItemView } from '@mychess/chess';

/** How long each position of the replay stays before the next move (R-308). */
export const REPLAY_STEP_MS = 300;

/**
 * How many of the line's moves the board shows while it replays; null
 * once it shows the asked position, or when there is nothing to replay.
 */
export type Replay = number | null;

/** The moves before the asked one: the asked move is the line's last. */
const movesBefore = (view: Pick<ReviewItemView, 'line'>): number =>
  view.line.moves.length - 1;

/**
 * The replay of an item as it loads: from the root, when moves lead to its
 * asked position; none for an item chained after a right answer, or none.
 */
export function replayOf(
  view: Pick<ReviewItemView, 'line' | 'reply'> | null,
): Replay {
  const fresh = view?.reply === null;
  return fresh && movesBefore(view) > 0 ? 0 : null;
}

/** One move further; null once that move brings the asked position. */
export function replayedOn(
  replay: Replay,
  view: Pick<ReviewItemView, 'line'>,
): Replay {
  if (replay === null) return null;
  const next = replay + 1;
  return next < movesBefore(view) ? next : null;
}
