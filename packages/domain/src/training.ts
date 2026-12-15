/**
 * Training rules outside the chess core: the player's settings (R-62, R-205, R-238, R-269),
 * when a result applies (S6 decisions 2-6; the batch protocol is in
 * training-results.ts), and the order new moves are taught in (R-145).
 */
import {
  DAY_MS,
  VARIATIONS_PER_DAY,
  DEFAULT_VARIATIONS_PER_DAY,
  DEFAULT_PACE,
  PACES,
  paceOf,
  QUEUE_LIMITS,
  ok,
  refuse,
  type Outcome,
  type PaceChoice,
  type Result,
} from '@mychess/chess';
import { z } from 'zod';
import { byDeadline } from './deadline';

/** Message-catalogue keys for the settings form's issues; the UI translates them. */
export const TRAINING_ISSUES = {
  reviewBudget: 'training.settings.reviewBudget',
  breakEvery: 'training.settings.breakEvery',
  learningHold: 'training.settings.learningHold',
  variationsPerDay: 'training.settings.variationsPerDay',
  repertoireVariationsPerDay: 'training.settings.repertoireVariationsPerDay',
  learnArrows: 'training.settings.learnArrows',
} as const;

/** A whole number from `min` to `max`, coerced from a form string. */
const wholeNumber = (min: number, max: number, error: string) =>
  z.coerce
    .number({ error })
    .int({ error })
    .min(min, { error })
    .max(max, { error });

/**
 * R-300: Reviews a day; R-303: a break offered every so many Reviews;
 * R-302: new variations held back above so many Reviews waiting (null is
 * off); R-269: variations a day; R-205: arrows when
 * learning new moves. `learnArrows` is a real boolean, never coerced: the
 * caller turns a form's checkbox into one.
 */
export const trainingSettingsSchema = z.object({
  reviewBudget: wholeNumber(10, 100, TRAINING_ISSUES.reviewBudget),
  breakEvery: wholeNumber(5, 50, TRAINING_ISSUES.breakEvery),
  learningHold: wholeNumber(10, 500, TRAINING_ISSUES.learningHold).nullable(),
  variationsPerDay: wholeNumber(
    VARIATIONS_PER_DAY.min,
    VARIATIONS_PER_DAY.max,
    TRAINING_ISSUES.variationsPerDay,
  ),
  learnArrows: z.boolean({ error: TRAINING_ISSUES.learnArrows }),
});
export type TrainingSettings = z.infer<typeof trainingSettingsSchema>;
/**
 * The defaults: the Steady pace (R-301), whose budget is the chess queue's
 * default and whose variations a day are the Allowance's (R-269), and the
 * arrows on (R-205).
 */
export const DEFAULT_TRAINING_SETTINGS: TrainingSettings = {
  reviewBudget: QUEUE_LIMITS.reviews,
  breakEvery: PACES[DEFAULT_PACE].breakEvery,
  learningHold: PACES[DEFAULT_PACE].learningHold,
  variationsPerDay: DEFAULT_VARIATIONS_PER_DAY,
  learnArrows: true,
};

/**
 * The pace the settings sit on (R-301): one of the four when every number
 * matches it, else `custom`. Derived, never stored, so editing a number
 * leaves the paces by itself.
 */
export const paceOfSettings = (settings: TrainingSettings): PaceChoice =>
  paceOf(settings);

/** A blank form field (or none) is "no number of its own", not 0. */
const blankAsNull = (value: unknown): unknown =>
  value === undefined || (typeof value === 'string' && value.trim() === '')
    ? null
    : value;

/**
 * R-238, R-269: a repertoire's own variations a day, in `VARIATIONS_PER_DAY`
 * as the default is, or null for "use the player's default".
 */
export const repertoireVariationsPerDaySchema = z.preprocess(
  blankAsNull,
  wholeNumber(
    VARIATIONS_PER_DAY.min,
    VARIATIONS_PER_DAY.max,
    TRAINING_ISSUES.repertoireVariationsPerDay,
  ).nullable(),
);

/**
 * The player's training settings with each repertoire's own variations a
 * day (R-238, R-269), as one save writes them: a number sets it, null
 * clears it (the default applies).
 */
export interface PlayerTrainingSettings extends TrainingSettings {
  readonly ownVariationsPerDay: ReadonlyMap<string, number | null>;
}

/**
 * The settings as the player typed them: the limits as sent (blank is no
 * number at all, not 0), the arrows a real boolean, and each repertoire's
 * own number by repertoire id. Which ids the player trains is the
 * repository's to check.
 */
export interface TrainingSettingsInput {
  readonly reviewBudget: unknown;
  readonly breakEvery: unknown;
  /** Blank is off (R-302). */
  readonly learningHold: unknown;
  readonly variationsPerDay: unknown;
  readonly learnArrows: boolean;
  readonly ownVariationsPerDay: Iterable<readonly [string, unknown]>;
}

/** A refused settings form: the first field out of range, by its catalogue key. */
export type TrainingSettingsRefusal =
  | {
      readonly reason:
        | typeof TRAINING_ISSUES.reviewBudget
        | typeof TRAINING_ISSUES.breakEvery
        | typeof TRAINING_ISSUES.learningHold
        | typeof TRAINING_ISSUES.variationsPerDay;
    }
  | {
      readonly reason: typeof TRAINING_ISSUES.repertoireVariationsPerDay;
      /** The repertoire whose own number was refused. */
      readonly repertoireId: string;
    };

/** A blank limit (or none) is no number at all, refused rather than read as 0. */
const blankAsMissing = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '')
    ? undefined
    : value;

/** Each repertoire's own number, or the first one refused. */
function ownNumbers(
  fields: Iterable<readonly [string, unknown]>,
): Result<Map<string, number | null>, TrainingSettingsRefusal> {
  const numbers = new Map<string, number | null>();
  for (const [repertoireId, raw] of fields) {
    const parsed = repertoireVariationsPerDaySchema.safeParse(raw);
    if (!parsed.success)
      return refuse(TRAINING_ISSUES.repertoireVariationsPerDay, {
        repertoireId,
      });
    numbers.set(repertoireId, parsed.data);
  }
  return ok(numbers);
}

/** The refusal of the first field of `fields` that does not parse, or its parsed values. */
function parseLimits(
  input: TrainingSettingsInput,
): Result<
  Pick<
    TrainingSettings,
    'reviewBudget' | 'breakEvery' | 'learningHold' | 'variationsPerDay'
  >,
  TrainingSettingsRefusal
> {
  const { shape } = trainingSettingsSchema;
  const reviewBudget = shape.reviewBudget.safeParse(
    blankAsMissing(input.reviewBudget),
  );
  if (!reviewBudget.success) return refuse(TRAINING_ISSUES.reviewBudget);
  const breakEvery = shape.breakEvery.safeParse(
    blankAsMissing(input.breakEvery),
  );
  if (!breakEvery.success) return refuse(TRAINING_ISSUES.breakEvery);
  const learningHold = shape.learningHold.safeParse(
    blankAsNull(input.learningHold),
  );
  if (!learningHold.success) return refuse(TRAINING_ISSUES.learningHold);
  const variationsPerDay = shape.variationsPerDay.safeParse(
    blankAsMissing(input.variationsPerDay),
  );
  if (!variationsPerDay.success)
    return refuse(TRAINING_ISSUES.variationsPerDay);
  return ok({
    reviewBudget: reviewBudget.data,
    breakEvery: breakEvery.data,
    learningHold: learningHold.data,
    variationsPerDay: variationsPerDay.data,
  });
}

/**
 * R-300 to R-303, R-205, R-238, R-269: the player's settings, or a refusal
 * naming the first field out of range: the review budget, the break, the
 * learning hold, the default variations a day, then the first repertoire
 * whose own number is refused.
 */
export function parseTrainingSettings(
  input: TrainingSettingsInput,
): Result<PlayerTrainingSettings, TrainingSettingsRefusal> {
  const limits = parseLimits(input);
  if (!limits.ok) return limits;
  const own = ownNumbers(input.ownVariationsPerDay);
  if (!own.ok) return own;
  return ok({
    ...limits.value,
    learnArrows: input.learnArrows,
    ownVariationsPerDay: own.value,
  });
}

/** Estimated time per Due Move on home (spec "Today" block); tunable. */
export const SECONDS_PER_REVIEW = 8;

/** The estimated minutes `due` Due Moves take, rounded up. */
export const estimatedMinutes = (due: number): number =>
  Math.ceil((due * SECONDS_PER_REVIEW) / 60);

/**
 * A Move that became Tracked (its learn pass finished), or a graded answer
 * (the chess core's Outcome).
 */
export type ResultKind = 'tracked' | Outcome;

/**
 * A tuple of every member of `T`: the compiler refuses one with a value
 * outside `T` or one that leaves a member of `T` out.
 */
const everyOf =
  <T extends string>() =>
  <const K extends readonly [T, ...T[]]>(
    kinds: K & ([T] extends [K[number]] ? unknown : never),
  ): K =>
    kinds;

/** Every ResultKind, at run time, for zod and the database's check. */
export const RESULT_KINDS = everyOf<ResultKind>()([
  'tracked',
  'pass',
  'lapse',
  'hint',
]);

/** How far back a queued result may be dated (S6 decision 2). */
export const RESULT_MAX_AGE_MS = 7 * DAY_MS;

/**
 * `answeredAt` inside [now - 7 days, now]: the instant a result is ordered,
 * graded and logged at (S6 decision 2).
 */
export const clampAnsweredAt = (at: Date, now: Date): Date =>
  new Date(
    Math.min(
      now.getTime(),
      Math.max(at.getTime(), now.getTime() - RESULT_MAX_AGE_MS),
    ),
  );

/**
 * Training refusals: message-catalogue keys the UI translates, or wire codes
 * the browser acts on.
 */
export const TRAINING_REFUSALS = {
  notHeld: 'training.notHeld',
  paused: 'training.paused',
  notTracked: 'training.notTracked',
  /** A result batch that can never be recorded (training-results.ts). */
  badBatch: 'training.badBatch',
} as const;

export interface TrainingRefusal {
  readonly reason: (typeof TRAINING_REFUSALS)[keyof typeof TRAINING_REFUSALS];
}

/** The repertoire a result names, as the player trains it now. */
export interface RecordFacts {
  /** Undefined when the player does not train that repertoire now. */
  readonly repertoire:
    { readonly paused: boolean; readonly holds: boolean } | undefined;
}

/**
 * S6 decision 6: may this result be recorded at all? Only for a repertoire
 * the player trains now that holds the move; a paused one takes no new
 * learning, but an answer already given is kept.
 */
export function canRecord(
  kind: ResultKind,
  facts: RecordFacts,
): Result<undefined, TrainingRefusal> {
  const { repertoire } = facts;
  if (!repertoire?.holds) {
    return refuse(TRAINING_REFUSALS.notHeld);
  }
  if (kind === 'tracked' && repertoire.paused) {
    return refuse(TRAINING_REFUSALS.paused);
  }
  return ok();
}

/**
 * The stored Review a result meets: none, or one with its last graded
 * time, null when it has not been graded yet.
 */
export type StoredFacts =
  | { readonly exists: false }
  | { readonly exists: true; readonly lastReview: Date | null };

/** Whether a result applies, and the instant to grade and log it at. */
export interface ResultAcceptance {
  readonly verdict: 'apply' | 'stale';
  /** `answeredAt` clamped to [now - 7 days, now]. */
  readonly at: Date;
}

/** A graded result earlier than the last graded time cannot be replayed. */
const gradedVerdict = (at: Date, lastReview: Date | null) =>
  lastReview !== null && at.getTime() < lastReview.getTime()
    ? 'stale'
    : 'apply';

/**
 * S6 decisions 2-3: apply, or keep only as a stale log entry. `answeredAt`
 * is first clamped to [now - 7 days, now]; the caller grades and logs at
 * the clamped instant returned. A move becomes Tracked once; a graded result
 * earlier than the last review is stale, as FSRS cannot replay out of order.
 */
export function acceptResult(
  kind: ResultKind,
  answeredAt: Date,
  stored: StoredFacts,
  now: Date,
): Result<ResultAcceptance, TrainingRefusal> {
  const at = clampAnsweredAt(answeredAt, now);
  if (kind === 'tracked') {
    return ok({ verdict: stored.exists ? 'stale' : 'apply', at });
  }
  if (!stored.exists) return refuse(TRAINING_REFUSALS.notTracked);
  return ok({ verdict: gradedVerdict(at, stored.lastReview), at });
}

/** How the player holds a repertoire: their own, or assigned by a coach. */
export type RepertoireKind = 'own' | 'assigned';

/** A repertoire as the learn order sees it (R-145). */
export interface TrainingEntry {
  readonly kind: RepertoireKind;
  /** effectiveDeadline, `YYYY-MM-DD`, or null. */
  readonly deadline: string | null;
  /** Its place in trainingRepertoires: own oldest first, then assigned. */
  readonly position: number;
}

const rank = (entry: TrainingEntry): number => {
  if (entry.kind === 'own') return 2;
  return entry.deadline === null ? 1 : 0;
};

/** R-145: deadline assignments earliest first, other assignments, own repertoires. */
export function learnOrder<T extends TrainingEntry>(
  entries: readonly T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      byDeadline(a.deadline, b.deadline) ||
      a.position - b.position,
  );
}
