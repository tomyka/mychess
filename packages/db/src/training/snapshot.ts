/**
 * What the training page starts from (S6 decision 1): the repertoires the
 * player trains, their held Reviews, the variations started today and the
 * open variation by repertoire, the player's limits, and what their real
 * games say of the moves trained (R-315), read in one snapshot. The
 * browser builds the queue and the learn plan from it with chess's pure
 * functions.
 */
import {
  allowanceOf,
  playerKeys,
  skippedLearnPass,
  reviewedToday,
  repertoireKeys,
  type Allowance,
  type RepertoireGraph,
  type ReviewPriority,
  type ReviewState,
  type Side,
} from '@mychess/chess';
import {
  dayEnd,
  dayStart,
  isTeachingMaterial,
  type TrainingSettings,
} from '@mychess/domain';
import { REPEATABLE_READ, type Executor } from '../client';
import { gamePriority } from '../game-priority';
import { isUuid } from '../ids';
import {
  assignedByMe,
  trainingEntries,
  type TrainingRepertoireEntry,
} from './entries';
import { variationsStartedBetween, openVariations } from './variation-learning';
import { reviewsOf, type StoredReview } from './reviews';
import { accountSettings, ownVariationsPerDay } from './settings';

/** Every repertoire the player trains, or one of them. */
export type TrainingScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'repertoire'; readonly repertoireId: string };

/** Another repertoire the player trains, for the "two answers" notice. */
export interface OtherTrainingRepertoire {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  readonly graph: RepertoireGraph;
}

export interface TrainingSnapshot {
  /** In learnOrder (R-145), paused ones included; one repertoire when scoped to it. */
  readonly entries: readonly TrainingRepertoireEntry[];
  /**
   * Every other repertoire the player trains, paused ones included, so a
   * scoped session still finds the other held repertoires that play a
   * different move in a position (S6 decision 6). Empty for every
   * repertoire: the entries hold them all.
   */
  readonly others: readonly OtherTrainingRepertoire[];
  /**
   * Reviews of keys the player's training repertoires hold (all of them,
   * paused ones included, so a held key is never dormant), by key: dormant
   * ones (R-44) are left out at read time.
   */
  readonly reviews: ReadonlyMap<string, ReviewState>;
  /** Tracked keys among them, a Review exists (for learnPlan, R-181). */
  readonly tracked: ReadonlySet<string>;
  /**
   * Held keys whose Review entered by "I know this" before R-274
   * (skippedAt set), for the skipped state of R-151; a subset of `tracked`.
   */
  readonly skippedLearnPass: ReadonlySet<string>;
  /**
   * The player's Allowance for their day (R-238, R-269): their default
   * variations a day, each trained repertoire's own number where it has one,
   * and the variations started so far, every repertoire whatever the scope.
   */
  readonly allowance: Allowance;
  /** The player's open variation by repertoire id (R-270), as stored. */
  readonly openVariations: ReadonlyMap<string, string>;
  /**
   * Moves the player reviewed in their day so far, among the held Reviews
   * (R-300): the budget left is the budget less this.
   */
  readonly reviewedToday: number;
  /** The rest of the player's settings: variations a day is the Allowance's. */
  readonly settings: SnapshotSettings;
  /**
   * What the player's games of the last twelve months say of the player
   * moves of `entries` (R-315): the review order and the learning order
   * read it.
   */
  readonly priority: ReviewPriority;
}

/** The player's training settings a snapshot carries beside its Allowance. */
type SnapshotSettings = Omit<TrainingSettings, 'variationsPerDay'>;

/**
 * The entries of `all` that every-repertoire training holds: all but the
 * account's teaching material (R-230), read only for it. Package-internal;
 * run it in the caller's REPEATABLE_READ transaction.
 */
export async function untaughtEntries(
  tx: Executor,
  playerId: string,
  all: readonly TrainingRepertoireEntry[],
): Promise<TrainingRepertoireEntry[]> {
  const assigned = await assignedByMe(tx, playerId);
  return all.filter((e) => !isTeachingMaterial(e, assigned));
}

/**
 * The entries the scope names; undefined when it names none the player
 * trains. Every repertoire leaves out the account's teaching material
 * (untaughtEntries); one repertoire still names it, so Train here works.
 */
async function scoped(
  tx: Executor,
  playerId: string,
  entries: readonly TrainingRepertoireEntry[],
  scope: TrainingScope,
): Promise<readonly TrainingRepertoireEntry[] | undefined> {
  if (scope.kind === 'all') return untaughtEntries(tx, playerId, entries);
  const named = entries.filter((e) => e.repertoire.id === scope.repertoireId);
  return named.length === 0 ? undefined : named;
}

/** The entries of `all` that `entries` leaves out, as others. */
const othersOf = (
  all: readonly TrainingRepertoireEntry[],
  entries: readonly TrainingRepertoireEntry[],
): OtherTrainingRepertoire[] =>
  all
    .filter((entry) => !entries.includes(entry))
    .map(({ repertoire, name, side }) => ({
      id: repertoire.id,
      name,
      side,
      graph: repertoire.graph,
    }));

/** The stored Reviews of keys `held`, as ReviewStates. */
function heldReviews(
  stored: ReadonlyMap<string, StoredReview>,
  held: ReadonlySet<string>,
): Map<string, ReviewState> {
  return new Map(
    [...stored]
      .filter(([key]) => held.has(key))
      .map(([key, { review }]) => [key, review]),
  );
}

/**
 * The keys of `held` whose stored Review entered by "I know this" (before
 * R-274).
 */
const skippedLearnPassKeys = (
  stored: ReadonlyMap<string, StoredReview>,
  held: ReadonlySet<string>,
): Set<string> =>
  new Set(
    [...stored]
      .filter(([key, review]) => held.has(key) && skippedLearnPass(review))
      .map(([key]) => key),
  );

/** The entries a snapshot reads: every one the player trains, and those in scope. */
interface SnapshotEntries {
  readonly all: readonly TrainingRepertoireEntry[];
  readonly entries: readonly TrainingRepertoireEntry[];
}

/**
 * The player's training snapshot of `entries` among `all`, every entry
 * they train (trainingEntries), at `now`. Package-internal; run it in the
 * caller's REPEATABLE_READ transaction.
 */
export async function snapshotOf(
  tx: Executor,
  playerId: string,
  { all, entries }: SnapshotEntries,
  now: Date,
): Promise<TrainingSnapshot> {
  const stored = await reviewsOf(tx, playerId);
  const held = repertoireKeys(all.map((e) => e.repertoire));
  const reviews = heldReviews(stored, held);
  const { variationsPerDay, ...settings } = await accountSettings(tx, playerId);
  return {
    entries,
    others: othersOf(all, entries),
    reviews,
    tracked: new Set(reviews.keys()),
    skippedLearnPass: skippedLearnPassKeys(stored, held),
    allowance: await allowanceIn(tx, playerId, { all, now, variationsPerDay }),
    openVariations: await openVariations(tx, playerId),
    reviewedToday: reviewedToday(reviews.values(), {
      start: dayStart(now),
      end: dayEnd(now),
    }),
    settings,
    priority: await gamePriority(tx, playerId, entryMoveKeys(entries), now),
  };
}

/** The distinct player move keys of `entries`. */
const entryMoveKeys = (
  entries: readonly TrainingRepertoireEntry[],
): string[] => [
  ...new Set(entries.flatMap(({ repertoire }) => playerKeys(repertoire.graph))),
];

/**
 * The player's Allowance at `now` (R-238, R-269): their default variations a
 * day, the own number of each repertoire of `all` that has one, and the
 * variations started in their day so far, every repertoire whatever the
 * scope.
 */
async function allowanceIn(
  tx: Executor,
  playerId: string,
  {
    all,
    now,
    variationsPerDay,
  }: {
    readonly all: readonly TrainingRepertoireEntry[];
    readonly now: Date;
    /** The player's default variations a day, from their settings. */
    readonly variationsPerDay: number;
  },
): Promise<Allowance> {
  const ids = new Set(all.map((e) => e.repertoire.id));
  return allowanceOf({
    variationsPerDay,
    own: await ownVariationsPerDay(tx, playerId, ids),
    started: await variationsStartedBetween(
      tx,
      playerId,
      dayStart(now),
      dayEnd(now),
    ),
  });
}

/**
 * The player's training snapshot for `scope` at `now`; undefined when the
 * scope names a repertoire the player does not train (another player's, a
 * forked or unassigned one, or a malformed id).
 */
export async function trainingSnapshot(
  db: Executor,
  playerId: string,
  scope: TrainingScope,
  now: Date,
): Promise<TrainingSnapshot | undefined> {
  if (scope.kind === 'repertoire' && !isUuid(scope.repertoireId)) {
    return undefined;
  }
  return db.transaction(async (tx) => {
    const all = await trainingEntries(tx, playerId);
    const entries = await scoped(tx, playerId, all, scope);
    return entries === undefined
      ? undefined
      : snapshotOf(tx, playerId, { all, entries }, now);
  }, REPEATABLE_READ);
}
