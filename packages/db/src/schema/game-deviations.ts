// What a Player's real games say for training (#498, R-315). Each goes with
// its Imported game, and so with the account (imported_games cascades from
// accounts). Private to the Player: no coach query reads them (R-283).
import { SIDES } from '@mychess/chess';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, oneOf } from '../schema-columns';
import { accounts } from './accounts';
import { importedGames } from './imported-games';

/**
 * A game's trace (chess `gameTrace`): each position where it was the
 * Player's move, by position key, and the move they played there (null
 * where the game ended). It does not depend on any repertoire.
 */
export const gamePositions = pgTable(
  'game_positions',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => importedGames.id, { onDelete: 'cascade' }),
    /** The position's place in the trace, from 0. */
    step: smallint('step').notNull(),
    positionKey: text('position_key').notNull(),
    san: text('san'),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.step] }),
    index('game_positions_position_idx').on(t.positionKey),
    check('game_positions_step_check', sql`${t.step} >= 0`),
  ],
);

/**
 * A real-game mistake applied once (R-315): the repertoire move the game
 * deviated from, the move the Player played instead, and whether a lapse
 * was applied (only to a learned move, never before its last review). The
 * row stays once applied, so the lapse is never applied twice; `current`
 * says whether it is the game's mistake now (R-318), the one review
 * priority counts.
 */
export const gameDeviations = pgTable(
  'game_deviations',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => importedGames.id, { onDelete: 'cascade' }),
    moveKey: text('move_key').notNull(),
    playedSan: text('played_san').notNull(),
    lapsed: boolean('lapsed').notNull(),
    current: boolean('current').notNull().default(true),
    createdAt: at('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.moveKey] })],
);

/**
 * The cover a Player's traced games of a side were last checked against
 * (#499), as chess `coverFingerprint`: when the cover of their repertoires
 * changes, their traced games are checked again. Derived state, so not in
 * the account export; it goes with the account.
 */
export const gameTraceCovers = pgTable(
  'game_trace_covers',
  {
    playerAccountId: text('player_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    side: text('side', { enum: SIDES }).notNull(),
    fingerprint: text('fingerprint').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerAccountId, t.side] }),
    check('game_trace_covers_side_check', oneOf(t.side, SIDES)),
  ],
);
