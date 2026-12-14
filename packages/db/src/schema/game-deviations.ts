// What a Player's real games say for training (#498, R-315). Each goes with
// its Imported game, and so with the account (imported_games cascades from
// accounts). Private to the Player: no coach query reads them (R-283).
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
import { at } from '../schema-columns';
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
 * was applied (only to a learned move, never before its last review).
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
    createdAt: at('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.moveKey] })],
);
