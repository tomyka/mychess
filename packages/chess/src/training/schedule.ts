import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
} from 'ts-fsrs';

/** R-76: the target retention is fixed, not a user setting. */
const TARGET_RETENTION = 0.9;
/**
 * R-316: fuzz is on, so moves learned together do not fall due on the same
 * days. ts-fsrs seeds it from the card and the review time, so a grade is
 * still reproducible; intervals under 3 days are never fuzzed.
 */
const scheduler = fsrs(
  generatorParameters({
    request_retention: TARGET_RETENTION,
    enable_fuzz: true,
  }),
);
/** One day in milliseconds. */
export const DAY_MS = 86_400_000;

/** A drill's result: a pass or a Lapse. R-61: a hint counts as a Lapse. */
export type Outcome = 'pass' | 'lapse' | 'hint';

/** The Review of one player move: its FSRS schedule and its Lapses. */
export interface ReviewState {
  readonly key: string;
  readonly fsrs: Card;
  readonly lapses: readonly Date[];
}

/**
 * The Review is in an FSRS learning or relearning step, due again within
 * minutes rather than days: a missed move that has not stuck yet (R-78).
 */
export const inShortTermStep = (review: ReviewState): boolean =>
  review.fsrs.state === State.Learning ||
  review.fsrs.state === State.Relearning;

/**
 * Starts review after the learn pass; R-58: the first review is due the
 * next day. R-319: the move starts in FSRS Review state, its learning steps
 * done by the learn pass, so a Lapse relearns it in one step (one repeat)
 * instead of restarting both learning steps: the first Good grade's
 * stability and difficulty, scheduled one day out.
 */
export function startReview(key: string, now: Date): ReviewState {
  const first = scheduler.next(createEmptyCard(now), now, Rating.Good).card;
  return {
    key,
    fsrs: {
      ...first,
      state: State.Review,
      learning_steps: 0,
      scheduled_days: 1,
      due: new Date(now.getTime() + DAY_MS),
    },
    lapses: [],
  };
}

/** Whether the Review is Due at `now`: from its due instant on. */
export const isDue = (review: ReviewState, now: Date): boolean =>
  review.fsrs.due.getTime() <= now.getTime();

export function grade(
  review: ReviewState,
  outcome: Outcome,
  now: Date,
): ReviewState {
  const passed = outcome === 'pass';
  const next = scheduler.next(
    review.fsrs,
    now,
    passed ? Rating.Good : Rating.Again,
  ).card;
  return {
    key: review.key,
    fsrs: next,
    lapses: passed ? review.lapses : [...review.lapses, now],
  };
}

/**
 * R-320: a miss in practice grades the Lapse as a review does and makes the
 * move due at once, so today's review asks it again.
 */
export function practiceLapse(
  review: ReviewState,
  outcome: Exclude<Outcome, 'pass'>,
  now: Date,
): ReviewState {
  const lapsed = grade(review, outcome, now);
  return { ...lapsed, fsrs: { ...lapsed.fsrs, due: now } };
}

/** The predicted probability, 0 to 1, that the player recalls the move at `now`. */
export function retrievability(review: ReviewState, now: Date): number {
  return scheduler.get_retrievability(review.fsrs, now, false);
}
