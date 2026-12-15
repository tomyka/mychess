/**
 * A real-game mistake as a lapse (R-315, R-24): when a mistake one of the
 * Player's Imported games shows is applied to the repertoire move. Only the
 * games of the last twelve months count (R-296's period), a lapse falls on a
 * move the Player has already learned (a mistake on a move not yet learned
 * only raises its variation in the learning order), at the game's time,
 * never in the future, and never before the move's last review: a later
 * training answer stands. Once per game and move is the store's
 * (`game_deviations`).
 */
import { refuse, ok, type Result } from '@mychess/chess';
import { importSince } from './import-period';

/** Why a mistake leaves the Review as it is: message-catalogue keys. */
export const DEVIATION_REFUSALS = {
  /** The Player has not learned the move yet (lead default, R-315). */
  notLearned: 'deviation.notLearned',
  /** The move was reviewed after the game: that answer stands. */
  laterAnswer: 'deviation.laterAnswer',
  /** The game is older than the period whose games count (R-315, R-296). */
  outOfPeriod: 'deviation.outOfPeriod',
} as const;

export interface DeviationRefusal {
  readonly reason: (typeof DEVIATION_REFUSALS)[keyof typeof DEVIATION_REFUSALS];
}

/** What a game says of its time. */
export interface GameTimes {
  /** When the game ended by its PGN tags (`pgnGameTime`); null without. */
  readonly pgnTime: Date | null;
  /** The day the game was played, as stored (YYYY-MM-DD); null without. */
  readonly playedOn: string | null;
  /** When the game was stored. */
  readonly storedAt: Date;
}

/**
 * The oldest instant whose games count at `now` (R-315): the last twelve
 * months, as an account import reads them (R-296).
 */
export const gamesSince = (now: Date): Date => importSince(now);

/** The last instant of a calendar day, in UTC. */
const endOfDay = (day: string): Date => new Date(`${day}T23:59:59.999Z`);

/**
 * The time a game's mistake is reviewed at: the game's end by its tags,
 * else the end of the day it was played, else when it was stored; never
 * after `now`.
 */
export function gameReviewTime(game: GameTimes, now: Date): Date {
  const at =
    game.pgnTime ??
    (game.playedOn === null ? game.storedAt : endOfDay(game.playedOn));
  return at.getTime() > now.getTime() ? now : at;
}

/** The Review a mistake would fall on, as it stands; undefined when the move is not learned. */
export interface LapsedReview {
  readonly lastReview: Date | null;
}

/**
 * Whether a mistake reviewed at `at` lapses the move (R-315): only a
 * learned move, only a game of the period, never before the move's last
 * review.
 */
export function deviationLapse(
  review: LapsedReview | undefined,
  at: Date,
  now: Date,
): Result<{ readonly at: Date }, DeviationRefusal> {
  if (at.getTime() < gamesSince(now).getTime())
    return refuse(DEVIATION_REFUSALS.outOfPeriod);
  if (review === undefined) return refuse(DEVIATION_REFUSALS.notLearned);
  const last = review.lastReview?.getTime() ?? -Infinity;
  if (at.getTime() < last) return refuse(DEVIATION_REFUSALS.laterAnswer);
  return ok({ at });
}

/**
 * A game's recorded Deviations: each repertoire move it was recorded
 * deviating from, and whether that is the game's mistake now.
 */
export type RecordedDeviations = ReadonlyMap<string, boolean>;

/** What a game's recorded Deviations become under its first mistake now (R-318). */
export interface DeviationChange {
  /**
   * The mistake's moves not recorded yet: each is recorded once, and
   * lapsed where `deviationLapse` allows.
   */
  readonly fresh: readonly string[];
  /** Whether a recorded move starts or stops being the game's mistake. */
  readonly reflag: boolean;
}

/**
 * The change a game's first mistake against the Repertoires the Player
 * trains now (`mistakeKeys`, the repertoire moves at its position; none
 * when the game shows none) makes to its `recorded` Deviations (R-318):
 * the game has at most one mistake at a time, the earliest, so only its
 * moves count for review priority. A recorded move is never forgotten: its
 * lapse stays, and it is not lapsed again should it count once more.
 */
export function deviationChange(
  recorded: RecordedDeviations,
  mistakeKeys: readonly string[],
): DeviationChange {
  const current = new Set(mistakeKeys);
  return {
    fresh: mistakeKeys.filter((key) => !recorded.has(key)),
    reflag: [...recorded].some(([key, flag]) => flag !== current.has(key)),
  };
}
