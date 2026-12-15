// A player's own games (#434): the Imported game of docs/CONTEXT.md. Private
// to the player in this slice; the coach's view (R-39, R-48) comes with the
// Deviation slice.
import { SIDES } from '@mychess/chess';
import {
  GAME_PLAYS,
  GAME_RESULTS,
  GAME_SOURCES,
  GAME_TEXT_MAX,
} from '@mychess/domain';
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, oneOf } from '../schema-columns';
import { accounts } from './accounts';

export const importedGames = pgTable(
  'imported_games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerAccountId: text('player_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    source: text('source', { enum: GAME_SOURCES }).notNull(),
    /** The source's id for the game; null for an uploaded or pasted PGN. */
    sourceGameId: text('source_game_id'),
    /** sha256 of the game's fingerprint (chess gameFingerprint), hex. */
    contentHash: text('content_hash').notNull(),
    pgn: text('pgn').notNull(),
    white: text('white').notNull(),
    black: text('black').notNull(),
    result: text('result', { enum: GAME_RESULTS }).notNull(),
    playedOn: date('played_on', { mode: 'string' }),
    event: text('event').notNull(),
    eco: text('eco'),
    opening: text('opening'),
    side: text('side', { enum: SIDES }).notNull(),
    /** Online or over the board (#486): `playedOf` when added, then the player's. */
    played: text('played', { enum: GAME_PLAYS }).notNull().default('otb'),
    /** The PGN TimeControl tag (`timeControlOf`), for the game's speed (R-312); null without one. */
    timeControl: text('time_control'),
    createdAt: at('created_at').notNull(),
    /**
     * When the game's trace was stored and its mistake applied (R-315);
     * null until then, and again once its side changes.
     */
    tracedAt: at('traced_at'),
    /**
     * The game's time (domain `gameReviewTime`), set when it is traced:
     * the one time its review priority window, recency weight and lapse
     * use (#502). Null until the game is first traced.
     */
    playedAt: at('played_at'),
  },
  (t) => [
    uniqueIndex('imported_games_player_hash_idx').on(
      t.playerAccountId,
      t.contentHash,
    ),
    uniqueIndex('imported_games_player_source_idx')
      .on(t.playerAccountId, t.source, t.sourceGameId)
      .where(sql`${t.sourceGameId} is not null`),
    index('imported_games_player_day_idx').on(
      t.playerAccountId,
      sql`${t.playedOn} desc nulls last`,
      t.createdAt,
    ),
    check('imported_games_source_check', oneOf(t.source, GAME_SOURCES)),
    check('imported_games_result_check', oneOf(t.result, GAME_RESULTS)),
    check('imported_games_side_check', oneOf(t.side, SIDES)),
    check('imported_games_played_check', oneOf(t.played, GAME_PLAYS)),
    check(
      'imported_games_played_at_check',
      sql`${t.tracedAt} is null or ${t.playedAt} is not null`,
    ),
    check(
      'imported_games_text_check',
      sql`char_length(${t.white}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))} and char_length(${t.black}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))} and char_length(${t.event}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))}`,
    ),
  ],
);
