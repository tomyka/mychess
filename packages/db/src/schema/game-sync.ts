// Where a player's import from a game source stopped (#435): the creation
// time of the newest game fetched, so the next press asks only for newer ones
// (null while no sync has fetched a game), and when the last successful sync
// ran, whether or not it fetched anything (#484).
import { GAME_SOURCES } from '@mychess/domain';
import { check, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { at, oneOf } from '../schema-columns';
import { accounts } from './accounts';

export const gameSync = pgTable(
  'game_sync',
  {
    playerAccountId: text('player_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    source: text('source', { enum: GAME_SOURCES }).notNull(),
    lastGameAt: at('last_game_at'),
    syncedAt: at('synced_at'),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerAccountId, t.source] }),
    check('game_sync_source_check', oneOf(t.source, GAME_SOURCES)),
  ],
);
