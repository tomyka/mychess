// S6's training tables (plan decisions 2-4): a player's Reviews (R-53: one
// per player and move key) and the log of every training result the browser
// sent. Both go with the account. drizzle-kit reads this file beside
// schema/ (drizzle.config.ts).
import { VARIATIONS_PER_DAY } from '@mychess/chess';
import { RESULT_KINDS } from '@mychess/domain';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts, variations, repertoires } from './schema';
import { at, between, oneOf } from './schema-columns';

/**
 * One Review: its FSRS card as columns (`due` indexed), the R-56 lapse
 * history, and how the move entered training: a learn pass (`learned_at`)
 * or "I know this" before R-274 (`skipped_at`), exactly one of the two.
 */
export const reviews = pgTable(
  'reviews',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    moveKey: text('move_key').notNull(),
    due: at('due').notNull(),
    stability: doublePrecision('stability').notNull(),
    difficulty: doublePrecision('difficulty').notNull(),
    elapsedDays: integer('elapsed_days').notNull(),
    scheduledDays: integer('scheduled_days').notNull(),
    learningSteps: integer('learning_steps').notNull(),
    reps: integer('reps').notNull(),
    lapses: integer('lapses').notNull(),
    /** ts-fsrs State: New 0, Learning 1, Review 2, Relearning 3. */
    state: smallint('state').notNull(),
    lastReview: at('last_review'),
    lapseTimes: at('lapse_times')
      .array()
      .notNull()
      .default(sql`'{}'`),
    learnedAt: at('learned_at'),
    skippedAt: at('skipped_at'),
    /**
     * The repertoire whose learn pass started this Review (R-238): its
     * daily allowance counts the move. Null for "I know this" (before
     * R-274), for Reviews
     * learned before #405, and once that repertoire is deleted.
     */
    learnedFromRepertoireId: uuid('learned_from_repertoire_id').references(
      () => repertoires.id,
      { onDelete: 'set null' },
    ),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.moveKey] }),
    index('reviews_player_due_idx').on(t.playerId, t.due),
    // A repertoire delete sets learned_from_repertoire_id null through it.
    index('reviews_learned_from_repertoire_idx').on(t.learnedFromRepertoireId),
    check(
      'reviews_entered_once',
      sql`(${t.learnedAt} is null) <> (${t.skippedAt} is null)`,
    ),
    check('reviews_state_check', between(t.state, 0, 3)),
  ],
);

/**
 * Every result the browser sent, applied or not, but for one naming nothing
 * the player holds (plan decisions 3-4). The primary key (player, result
 * id) makes a result the player resent a duplicate; another player's id
 * never touches this player's results. `repertoire_id` has no foreign key
 * on purpose: the log is the player's history and outlives a deleted
 * repertoire.
 */
export const reviewResults = pgTable(
  'review_results',
  {
    resultId: uuid('result_id').notNull(),
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    moveKey: text('move_key').notNull(),
    repertoireId: uuid('repertoire_id').notNull(),
    kind: text('kind', { enum: RESULT_KINDS }).notNull(),
    answeredAt: at('answered_at').notNull(),
    applied: boolean('applied').notNull(),
    receivedAt: at('received_at').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'review_results_player_result_pk',
      columns: [t.playerId, t.resultId],
    }),
    index('review_results_player_idx').on(t.playerId, t.answeredAt),
    check('review_results_kind_check', oneOf(t.kind, RESULT_KINDS)),
  ],
);

/**
 * A player's own variations a day for one repertoire they train (R-238,
 * R-269); no row means the player's default (`accounts.variations_per_day`).
 * A row for a repertoire the player no longer trains is kept but never read.
 */
export const repertoireTrainingSettings = pgTable(
  'repertoire_training_settings',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    repertoireId: uuid('repertoire_id')
      .notNull()
      .references(() => repertoires.id, { onDelete: 'cascade' }),
    variationsPerDay: integer('variations_per_day').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.repertoireId] }),
    check(
      'repertoire_training_settings_variations_per_day_check',
      between(
        t.variationsPerDay,
        VARIATIONS_PER_DAY.min,
        VARIATIONS_PER_DAY.max,
      ),
    ),
  ],
);

/**
 * A variation a player started learning (R-269, R-270): written with its
 * first move a learn pass taught, completed when it has no untracked own
 * move left, whether its last one was learned or an edit removed it
 * (R-271). At most one open (uncompleted) row per player and repertoire.
 * Deleting the variation deletes its rows.
 */
export const variationLearning = pgTable(
  'variation_learning',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    repertoireId: uuid('repertoire_id').notNull(),
    variationId: text('variation_id').notNull(),
    startedAt: at('started_at').notNull(),
    completedAt: at('completed_at'),
  },
  (t) => [
    primaryKey({
      name: 'variation_learning_pk',
      columns: [t.playerId, t.repertoireId, t.variationId, t.startedAt],
    }),
    foreignKey({
      name: 'variation_learning_variation_fk',
      columns: [t.repertoireId, t.variationId],
      foreignColumns: [variations.repertoireId, variations.variationId],
    }).onDelete('cascade'),
    uniqueIndex('variation_learning_one_open')
      .on(t.playerId, t.repertoireId)
      .where(sql`${t.completedAt} is null`),
    index('variation_learning_player_started_idx').on(t.playerId, t.startedAt),
    // A variation delete cascades through it; an edit reads the repertoire's open rows.
    index('variation_learning_variation_idx').on(t.repertoireId, t.variationId),
  ],
);
