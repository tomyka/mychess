/**
 * Imported games (#434), the player's own, private to them. Every function
 * is scoped to `playerId`: the session account, never a value from a form
 * (CLAUDE.md, Q26). A malformed id names nothing (isUuid).
 */
import { createHash } from 'node:crypto';
import type { Side } from '@mychess/chess';
import {
  roomLeft,
  type GameResult,
  type GameSource,
  type ImportedGameValue,
  type PlayerOutcome,
} from '@mychess/domain';
import { and, asc, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Executor } from './client';
import { isUuid } from './ids';
import { importedGames } from './schema';

export interface StoredGame {
  readonly id: string;
  readonly source: GameSource;
  readonly white: string;
  readonly black: string;
  readonly result: GameResult;
  readonly playedOn: string | null;
  readonly event: string;
  readonly eco: string | null;
  readonly opening: string | null;
  readonly side: Side;
  readonly createdAt: Date;
}

export interface GameFilter {
  readonly side: Side | null;
  /** The result as the player's side sees it. */
  readonly outcome: PlayerOutcome | null;
}

export interface AddedGames {
  readonly added: number;
  readonly duplicates: number;
  /** Games the cap left out. */
  readonly notStored: number;
}

/** A game to store, with the fingerprint its content hash is made from. */
export interface GameToStore {
  readonly value: ImportedGameValue;
  readonly fingerprint: string;
}

const sha256 = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

const columns = {
  id: importedGames.id,
  source: importedGames.source,
  white: importedGames.white,
  black: importedGames.black,
  result: importedGames.result,
  playedOn: importedGames.playedOn,
  event: importedGames.event,
  eco: importedGames.eco,
  opening: importedGames.opening,
  side: importedGames.side,
  createdAt: importedGames.createdAt,
};

const ownedBy = (playerId: string): SQL =>
  eq(importedGames.playerAccountId, playerId);

/** Locks the player's account row so two uploads count and insert one after the other. */
async function lockPlayer(tx: Executor, playerId: string): Promise<void> {
  await tx.execute(
    sql`select 1 from accounts where id = ${playerId} for update`,
  );
}

export async function countImportedGames(
  db: Executor,
  playerId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(importedGames)
    .where(ownedBy(playerId));
  return row?.n ?? 0;
}

/** Inserts one game; false when the player already has it (same content hash). */
async function insertOne(
  tx: Executor,
  playerId: string,
  { value, fingerprint }: GameToStore,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .insert(importedGames)
    .values({
      ...value,
      playerAccountId: playerId,
      contentHash: sha256(fingerprint),
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: importedGames.id });
  return rows.length > 0;
}

/**
 * Stores the games in order, skipping those already stored (same content
 * hash; a duplicate takes no room), until the cap is reached; the games not
 * yet tried then are `notStored`. The count and the inserts run under one
 * lock on the account row, so parallel uploads cannot pass the cap together.
 */
export function addImportedGames(
  db: Executor,
  playerId: string,
  games: readonly GameToStore[],
  now: Date,
): Promise<AddedGames> {
  return db.transaction(async (tx) => {
    await lockPlayer(tx, playerId);
    let room = roomLeft(await countImportedGames(tx, playerId));
    let added = 0;
    let duplicates = 0;
    for (const game of games) {
      if (room === 0) break;
      if (await insertOne(tx, playerId, game, now)) {
        added += 1;
        room -= 1;
      } else {
        duplicates += 1;
      }
    }
    return { added, duplicates, notStored: games.length - added - duplicates };
  });
}

/** The outcome filter as SQL over the stored result and side. */
function outcomeIs(outcome: PlayerOutcome): SQL {
  const winResults = { white: '1-0', black: '0-1' } as const;
  switch (outcome) {
    case 'win':
      return sql`(${importedGames.side} = 'white' and ${importedGames.result} = ${winResults.white}) or (${importedGames.side} = 'black' and ${importedGames.result} = ${winResults.black})`;
    case 'loss':
      return sql`(${importedGames.side} = 'white' and ${importedGames.result} = ${winResults.black}) or (${importedGames.side} = 'black' and ${importedGames.result} = ${winResults.white})`;
    case 'draw':
      return sql`${importedGames.result} = '1/2-1/2'`;
    case 'unknown':
      return sql`${importedGames.result} = '*'`;
  }
}

const filtered = (playerId: string, f: GameFilter): SQL | undefined =>
  and(
    ownedBy(playerId),
    f.side === null ? undefined : eq(importedGames.side, f.side),
    f.outcome === null ? undefined : sql`(${outcomeIs(f.outcome)})`,
  );

export async function listImportedGames(
  db: Executor,
  playerId: string,
  filter: GameFilter,
  page: { readonly offset: number; readonly limit: number },
): Promise<{ readonly games: StoredGame[]; readonly total: number }> {
  const where = filtered(playerId, filter);
  const games = await db
    .select(columns)
    .from(importedGames)
    .where(where)
    .orderBy(
      sql`${importedGames.playedOn} desc nulls last`,
      desc(importedGames.createdAt),
      desc(importedGames.id),
    )
    .offset(page.offset)
    .limit(page.limit);
  const [row] = await db
    .select({ n: count() })
    .from(importedGames)
    .where(where);
  return { games, total: row?.n ?? 0 };
}

/** A stored game as the data export holds it: no id, no content hash. */
export interface ExportedGameRow {
  readonly source: GameSource;
  readonly white: string;
  readonly black: string;
  readonly result: GameResult;
  readonly playedOn: string | null;
  readonly event: string;
  readonly opening: string | null;
  readonly side: Side;
  readonly pgn: string;
  readonly createdAt: Date;
}

/** All the player's games, oldest added first, for the account export. */
export function exportedGameRows(
  db: Executor,
  playerId: string,
): Promise<ExportedGameRow[]> {
  return db
    .select({
      source: importedGames.source,
      white: importedGames.white,
      black: importedGames.black,
      result: importedGames.result,
      playedOn: importedGames.playedOn,
      event: importedGames.event,
      opening: importedGames.opening,
      side: importedGames.side,
      pgn: importedGames.pgn,
      createdAt: importedGames.createdAt,
    })
    .from(importedGames)
    .where(ownedBy(playerId))
    .orderBy(asc(importedGames.createdAt), asc(importedGames.id));
}

export async function getImportedGame(
  db: Executor,
  playerId: string,
  id: string,
): Promise<(StoredGame & { readonly pgn: string }) | undefined> {
  if (!isUuid(id)) return undefined;
  const [row] = await db
    .select({ ...columns, pgn: importedGames.pgn })
    .from(importedGames)
    .where(and(ownedBy(playerId), eq(importedGames.id, id)));
  return row;
}

export async function setImportedGameSide(
  db: Executor,
  playerId: string,
  id: string,
  side: Side,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .update(importedGames)
    .set({ side })
    .where(and(ownedBy(playerId), eq(importedGames.id, id)))
    .returning({ id: importedGames.id });
  return rows.length > 0;
}

export async function deleteImportedGame(
  db: Executor,
  playerId: string,
  id: string,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .delete(importedGames)
    .where(and(ownedBy(playerId), eq(importedGames.id, id)))
    .returning({ id: importedGames.id });
  return rows.length > 0;
}
