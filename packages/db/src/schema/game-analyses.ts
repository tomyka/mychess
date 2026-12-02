// A game's saved analysis (#473; R-289, R-291): one per Imported game,
// written once when the Player's browser finishes it. It goes with its
// game, and so with the account (imported_games cascades from accounts).
// Coach visibility is not decided (R-289): no coach query reads it.
import type { PositionEvaluation } from '@mychess/chess';
import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { at } from '../schema-columns';
import { importedGames } from './imported-games';

export const gameAnalyses = pgTable(
  'game_analyses',
  {
    gameId: uuid('game_id')
      .primaryKey()
      .references(() => importedGames.id, { onDelete: 'cascade' }),
    /** The engine that ran it, such as `stockfish-19.0.1-lite`. */
    engine: text('engine').notNull(),
    /** Nodes per position (ENGINE_NODES_PER_POSITION at the time). */
    nodes: integer('nodes').notNull(),
    /** Parts the positions were split into (ENGINE_PARTS at the time). */
    parts: integer('parts').notNull(),
    /** One `{ score, best }` per position, by ply, the start first. */
    evaluations: jsonb('evaluations')
      .$type<readonly PositionEvaluation[]>()
      .notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [
    check('game_analyses_nodes_check', sql`${t.nodes} > 0`),
    check('game_analyses_parts_check', sql`${t.parts} > 0`),
    check(
      'game_analyses_evaluations_check',
      sql`jsonb_typeof(${t.evaluations}) = 'array'`,
    ),
  ],
);
