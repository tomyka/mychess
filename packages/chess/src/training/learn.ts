/**
 * How a move enters review: the learn pass (R-55). It starts the move's
 * Review here, so a caller cannot schedule a move that was never learned or
 * skip the next-day first review.
 */
import { startReview, type ReviewState } from './schedule';

export type LearnEvent = 'seen' | 'correct' | 'wrong';

/**
 * A move in its learn pass: its arrow `shown`, then `asked` blind. Once
 * `tracked` (the pass finished) it carries its new Review, the first one
 * due the next day.
 */
export type LearnState =
  | { readonly key: string; readonly step: 'shown' | 'asked' }
  | {
      readonly key: string;
      readonly step: 'tracked';
      readonly review: ReviewState;
    };

/** The pass starts with the arrow shown. */
export const startLearn = (key: string): LearnState => ({ key, step: 'shown' });

/**
 * R-205: the pass without its arrow, asked blind first. A wrong answer goes
 * to `shown`, so the arrow appears as after a lapse (R-59).
 */
export const askLearn = (key: string): LearnState => ({ key, step: 'asked' });

/**
 * Arrow shown, then a blind retest; one correct retest ends the pass and
 * starts the Review at `now`, a wrong one shows the arrow again (R-55).
 * Events that do not apply to the step change nothing.
 */
export function learnStep(
  state: LearnState,
  event: LearnEvent,
  now: Date,
): LearnState {
  const { key, step } = state;
  if (step === 'shown' && event === 'seen') return { key, step: 'asked' };
  if (step !== 'asked' || event === 'seen') return state;
  return event === 'correct'
    ? { key, step: 'tracked', review: startReview(key, now) }
    : { key, step: 'shown' };
}
