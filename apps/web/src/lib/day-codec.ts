// The training day as plain data and back (#408): the one place the day's
// Maps and Sets become the arrays a page sends the browser, and the arrays
// become the day again. The server builds the day from its snapshot
// (server/training.ts) and encodes it; the browser decodes it, the training
// screen through `dayOf` (lib/training-day.ts), a repertoire page from its
// narrowed encoding. The repertoires travel apart, as the training page's
// entries or a repertoire page's own graph, and so does a focus, which the
// URL names. Client-safe: chess only, no db or server import.
import {
  allowanceOf,
  trackedIn,
  type Allowance,
  type LearnDay,
  type QueueLimits,
  type ReviewState,
  type TrainingDay,
  type TrainingRepertoire,
} from '@mychess/chess';

/** Counts by repertoire id, as pairs. */
type Counts = readonly (readonly [string, number])[];

/** An Allowance as plain data: its counts as pairs. */
export interface AllowanceData {
  readonly newPerDay: number;
  readonly ownNewPerDay: Counts;
  readonly taughtToday: Counts;
}

/** What learning reads of a day (`LearnDay`), as plain data. */
export interface LearnDayData {
  readonly tracked: readonly string[];
  readonly allowance: AllowanceData;
}

/** A training day as plain data: its Reviews by key become a list. */
export interface DayData extends LearnDayData {
  readonly reviews: readonly ReviewState[];
  readonly knownWithoutLearning: readonly string[];
  readonly limits: QueueLimits;
}

const encodeAllowance = (allowance: Allowance): AllowanceData => ({
  newPerDay: allowance.newPerDay,
  ownNewPerDay: [...allowance.ownNewPerDay],
  taughtToday: [...allowance.taughtToday],
});

/** The Allowance `data` holds, as a page reads a limit from it. */
export const decodeAllowance = (data: AllowanceData): Allowance =>
  allowanceOf({
    newPerDay: data.newPerDay,
    own: data.ownNewPerDay,
    taught: data.taughtToday,
  });

/** What learning reads of `day`, as plain data. */
export const encodeLearnDay = (day: LearnDay): LearnDayData => ({
  tracked: [...day.tracked],
  allowance: encodeAllowance(day.allowance),
});

/** The learn day `data` holds over `repertoires`, without a focus. */
export const decodeLearnDay = (
  data: LearnDayData,
  repertoires: readonly TrainingRepertoire[],
): LearnDay => ({
  repertoires: [...repertoires],
  tracked: new Set(data.tracked),
  allowance: decodeAllowance(data.allowance),
});

/** `day` as plain data, without its repertoires and focus. */
export const encodeDay = (day: TrainingDay): DayData => ({
  ...encodeLearnDay(day),
  reviews: [...day.reviews.values()],
  knownWithoutLearning: [...day.knownWithoutLearning],
  limits: { ...day.limits },
});

/** The training day `data` holds over `repertoires`, without a focus. */
export const decodeDay = (
  data: DayData,
  repertoires: readonly TrainingRepertoire[],
): TrainingDay => ({
  ...decodeLearnDay(data, repertoires),
  reviews: new Map(data.reviews.map((review) => [review.key, review])),
  knownWithoutLearning: new Set(data.knownWithoutLearning),
  limits: { ...data.limits },
});

/** The pairs of `counts` that are `repertoireId`'s. */
const countsOf = (
  counts: ReadonlyMap<string, number>,
  repertoireId: string,
): Counts => [...counts].filter(([id]) => id === repertoireId);

/**
 * What learning reads of `day` for `repertoire` alone, as its page needs
 * it: only its own tracked moves and its own Allowance counts, not the
 * whole day's. Decoded over that repertoire, it learns as the whole day
 * learns it (R-206, R-238): a learn plan reads no other repertoire's moves
 * nor counts.
 */
export const encodeRepertoireLearn = (
  day: LearnDay,
  repertoire: TrainingRepertoire,
): LearnDayData =>
  encodeLearnDay({
    repertoires: [repertoire],
    tracked: new Set(trackedIn(repertoire.graph, day.tracked)),
    allowance: allowanceOf({
      newPerDay: day.allowance.newPerDay,
      own: countsOf(day.allowance.ownNewPerDay, repertoire.id),
      taught: countsOf(day.allowance.taughtToday, repertoire.id),
    }),
  });
