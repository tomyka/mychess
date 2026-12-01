/**
 * A training day as plain data and back (#408): the one place the day's
 * Maps and Sets become the arrays a page sends the browser, and the arrays,
 * parsed, become the day again (parse at the edges). The repertoires travel
 * apart, as the page's entries, and so does a focus, which the URL names.
 * Client-safe: zod and chess only.
 */
import { z } from 'zod';
import { variationIdSchema } from '../repertoire/schema';
import { allowanceOf } from './allowance';
import type { QueueLimits } from './queue';
import type { ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import { reviewStateSchema } from './stored-review';
import type { TrainingDay } from './training-day';

/** Something of each repertoire, as pairs of its id and the thing. */
type ByRepertoire<T> = readonly (readonly [string, T])[];

/** A training day as plain data, without its repertoires and focus. */
export interface PlainDay {
  /** Its held Reviews, each once. */
  readonly reviews: readonly ReviewState[];
  readonly tracked: readonly string[];
  readonly knownWithoutLearning: readonly string[];
  /** Its Allowance, the counts as pairs. */
  readonly allowance: {
    readonly variationsPerDay: number;
    readonly ownVariationsPerDay: ByRepertoire<number>;
    readonly startedToday: ByRepertoire<number>;
  };
  /** The open variation by repertoire id, as pairs (R-270). */
  readonly openVariations: ByRepertoire<string>;
  readonly limits: QueueLimits;
}

const count = z.number().int().nonnegative();
const repertoireId = z.string().min(1);
const counts = z.array(z.tuple([repertoireId, count]));

/** Typed as a PlainDay schema, so the compiler checks the parsed shape. */
const plainDaySchema: z.ZodType<PlainDay> = z.object({
  reviews: z.array(reviewStateSchema),
  tracked: z.array(z.string()),
  knownWithoutLearning: z.array(z.string()),
  allowance: z.object({
    variationsPerDay: count,
    ownVariationsPerDay: counts,
    startedToday: counts,
  }),
  openVariations: z.array(z.tuple([repertoireId, variationIdSchema])),
  limits: z.object({ reviews: count.nullable() }),
});

/** `day` as plain data, without its repertoires and focus. */
export const dayToPlain = (day: TrainingDay): PlainDay => ({
  reviews: [...day.reviews.values()],
  tracked: [...day.tracked],
  knownWithoutLearning: [...day.knownWithoutLearning],
  allowance: {
    variationsPerDay: day.allowance.variationsPerDay,
    ownVariationsPerDay: [...day.allowance.ownVariationsPerDay],
    startedToday: [...day.allowance.startedToday],
  },
  openVariations: [...day.openVariations],
  limits: { ...day.limits },
});

/**
 * The training day `data` holds over `repertoires`, without a focus.
 * `data` is parsed first: the server built it from this deploy's schema;
 * data that does not parse is a bug, so it throws.
 */
export function dayFromPlain(
  data: unknown,
  repertoires: readonly TrainingRepertoire[],
): TrainingDay {
  const plain = plainDaySchema.parse(data);
  return {
    repertoires: [...repertoires],
    reviews: new Map(plain.reviews.map((review) => [review.key, review])),
    tracked: new Set(plain.tracked),
    knownWithoutLearning: new Set(plain.knownWithoutLearning),
    allowance: allowanceOf({
      variationsPerDay: plain.allowance.variationsPerDay,
      own: plain.allowance.ownVariationsPerDay,
      started: plain.allowance.startedToday,
    }),
    openVariations: new Map(plain.openVariations),
    limits: { ...plain.limits },
  };
}
