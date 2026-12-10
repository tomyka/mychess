/**
 * Imported games (#434), the player's own, private to them. Every function
 * is scoped to `playerId`: the session account, never a value from a form
 * (CLAUDE.md, Q26). A malformed id names nothing (isUuid).
 */
import { createHash } from 'node:crypto';
import { SIDES, type Side } from '@mychess/chess';
import {
  cursorMayAdvance,
  GAME_RESULTS,
  GAME_SOURCES,
  outcomeFor,
  roomLeft,
  type GameResult,
  type GameSource,
  type GameToStore,
  type PlayerOutcome,
} from '@mychess/domain';
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNotNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { countSchema } from './coach-queries';
import { advanceGameSync, type GameSyncCursor } from './game-sync';
import { isUuid } from './ids';
import { gameAnalyses, importedGames } from './schema';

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

/** A game opened on its own page: the source's own id for it too, null for an upload. */
interface OpenedGame extends StoredGame {
  readonly sourceGameId: string | null;
}

export interface GameFilter {
  readonly side: Side | null;
  /** The result as the player's side sees it. */
  readonly outcome: PlayerOutcome | null;
  /**
   * A part of the opponent's name, the ECO code or the opening name, any
   * case (#484); null for no search. Taken literally: `%` and `_` match
   * themselves.
   */
  readonly search: string | null;
  /**
   * An opening family (#484): the opening name before its first `:`, as
   * `openingFamily` in packages/chess reads it; null for every opening.
   */
  readonly family: string | null;
}

export interface AddedGames {
  readonly added: number;
  readonly duplicates: number;
  /** The numbers (`game`) of the new games the cap left out. */
  readonly notStored: readonly number[];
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

/** A game's columns as every read parses them (CLAUDE.md: parse at the edges). */
const gameFields = {
  source: z.enum(GAME_SOURCES),
  white: z.string(),
  black: z.string(),
  result: z.enum(GAME_RESULTS),
  playedOn: z.iso.date().nullable(),
  event: z.string(),
  opening: z.string().nullable(),
  side: z.enum(SIDES),
  createdAt: z.date(),
};

const storedGameSchema = z.object({
  ...gameFields,
  id: z.uuid(),
  eco: z.string().nullable(),
});

const storedGameRowsSchema = z.array(storedGameSchema);

const openedGameRowsSchema = z.array(
  storedGameSchema.extend({
    pgn: z.string(),
    sourceGameId: z.string().nullable(),
  }),
);

const exportedGameRowsSchema = z.array(
  z.object({
    ...gameFields,
    pgn: z.string(),
    engine: z.string().nullable(),
    nodes: z.number().int().nullable(),
    parts: z.number().int().nullable(),
    // As stored: the export hands the person their data, never refuses it.
    evaluations: z.json(),
    analysedAt: z.date().nullable(),
  }),
);

type ExportedGameColumns = z.infer<typeof exportedGameRowsSchema>[number];

const countRowsSchema = z.array(z.object({ n: countSchema }));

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
  const [row] = countRowsSchema.parse(
    await db
      .select({ n: count() })
      .from(importedGames)
      .where(ownedBy(playerId)),
  );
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

/** Whether the player already has a game with this content hash. */
async function isStored(
  tx: Executor,
  playerId: string,
  { fingerprint }: GameToStore,
): Promise<boolean> {
  const rows = await tx
    .select({ id: importedGames.id })
    .from(importedGames)
    .where(
      and(
        ownedBy(playerId),
        eq(importedGames.contentHash, sha256(fingerprint)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

type Placed = 'added' | 'duplicate' | 'notStored';

/** What becomes of one game, given the room left (a duplicate takes none). */
async function place(
  tx: Executor,
  playerId: string,
  game: GameToStore,
  { room, now }: { readonly room: number; readonly now: Date },
): Promise<Placed> {
  if (room > 0) {
    return (await insertOne(tx, playerId, game, now)) ? 'added' : 'duplicate';
  }
  return (await isStored(tx, playerId, game)) ? 'duplicate' : 'notStored';
}

/**
 * Stores the games in order. A game already stored (same content hash) is a
 * duplicate whether or not room is left and takes none; a new game is stored
 * while room remains, else its `game` number is in `notStored`. The count
 * and the inserts run under one lock on the account row, so parallel uploads
 * cannot pass the cap together.
 */
export function addImportedGames(
  db: Executor,
  playerId: string,
  games: readonly GameToStore[],
  now: Date,
): Promise<AddedGames> {
  return db.transaction(async (tx) => {
    await lockPlayer(tx, playerId);
    return storeGames(tx, playerId, games, now);
  });
}

/**
 * As `addImportedGames`, and moves the import cursor (#435) in the same
 * transaction, after the lock, whether or not any game was new: a press that
 * finds only games already stored still moves it. The cursor does not move
 * when the cap left a game out (`cursorMayAdvance`), so that game is
 * fetched again on a later press. A failed insert rolls both back.
 */
export function addImportedGamesWithCursor(
  db: Executor,
  playerId: string,
  games: readonly GameToStore[],
  { now, cursor }: { readonly now: Date; readonly cursor: GameSyncCursor },
): Promise<AddedGames> {
  return db.transaction(async (tx) => {
    await lockPlayer(tx, playerId);
    const result = await storeGames(tx, playerId, games, now);
    if (cursorMayAdvance(result.notStored)) {
      await advanceGameSync(tx, playerId, cursor, now);
    }
    return result;
  });
}

/** The count and inserts of `addImportedGames`; the caller holds the lock. */
async function storeGames(
  tx: Executor,
  playerId: string,
  games: readonly GameToStore[],
  now: Date,
): Promise<AddedGames> {
  let room = roomLeft(await countImportedGames(tx, playerId));
  let added = 0;
  let duplicates = 0;
  const notStored: number[] = [];
  for (const game of games) {
    const placed = await place(tx, playerId, game, { room, now });
    if (placed === 'added') {
      added += 1;
      room -= 1;
    } else if (placed === 'duplicate') {
      duplicates += 1;
    } else {
      notStored.push(game.game);
    }
  }
  return { added, duplicates, notStored };
}

/**
 * The outcome filter as SQL over the stored result and side, derived from
 * the domain's `outcomeFor` so the two cannot drift: the (side, result)
 * pairs that give the outcome.
 */
function outcomeIs(outcome: PlayerOutcome): SQL {
  const pairs = SIDES.flatMap((side) =>
    GAME_RESULTS.filter((result) => outcomeFor(result, side) === outcome).map(
      (result) =>
        sql`(${importedGames.side} = ${side} and ${importedGames.result} = ${result})`,
    ),
  );
  return sql`(${sql.join(pairs, sql` or `)})`;
}

/** `text` as a LIKE pattern that matches it anywhere, its wildcards taken literally. */
const containing = (text: string): string =>
  `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** The other side's name: the opponent of the player's side. */
const opponent = sql`case when ${importedGames.side} = 'white' then ${importedGames.black} else ${importedGames.white} end`;

/** The search over the opponent's name, the ECO code and the opening name. */
function searchIs(search: string): SQL {
  const pattern = containing(search);
  return sql`(${opponent} ilike ${pattern} or ${importedGames.eco} ilike ${pattern} or ${importedGames.opening} ilike ${pattern})`;
}

/** The opening family as `openingFamily` reads it: the name before its first `:`, trimmed. */
const familyOf = sql`trim(split_part(${importedGames.opening}, ':', 1))`;

const filtered = (playerId: string, f: GameFilter): SQL | undefined =>
  and(
    ownedBy(playerId),
    f.side === null ? undefined : eq(importedGames.side, f.side),
    f.outcome === null ? undefined : sql`(${outcomeIs(f.outcome)})`,
    f.search === null ? undefined : searchIs(f.search),
    f.family === null ? undefined : sql`${familyOf} = ${f.family}`,
  );

const openingCountRowsSchema = z.array(
  z.object({ opening: z.string(), games: z.number().int() }),
);

/**
 * How many of the player's games have each opening name (#484), for the
 * opening filter; games with no opening are left out. The caller folds the
 * names into families with `openingFamily`.
 */
export async function openingCounts(
  db: Executor,
  playerId: string,
): Promise<{ readonly opening: string; readonly games: number }[]> {
  return openingCountRowsSchema.parse(
    await db
      .select({
        opening: sql<string>`${importedGames.opening}`,
        games: count(),
      })
      .from(importedGames)
      .where(and(ownedBy(playerId), isNotNull(importedGames.opening)))
      .groupBy(importedGames.opening)
      .orderBy(asc(importedGames.opening)),
  );
}

export async function listImportedGames(
  db: Executor,
  playerId: string,
  filter: GameFilter,
  page: { readonly offset: number; readonly limit: number },
): Promise<{ readonly games: StoredGame[]; readonly total: number }> {
  const where = filtered(playerId, filter);
  const games = storedGameRowsSchema.parse(
    await db
      .select(columns)
      .from(importedGames)
      .where(where)
      .orderBy(
        sql`${importedGames.playedOn} desc nulls last`,
        desc(importedGames.createdAt),
        desc(importedGames.id),
      )
      .offset(page.offset)
      .limit(page.limit),
  );
  const [row] = countRowsSchema.parse(
    await db.select({ n: count() }).from(importedGames).where(where),
  );
  return { games, total: row?.n ?? 0 };
}

/** A game's saved analysis as the export holds it (R-291); labels and accuracy are derived. */
interface ExportedAnalysisRow {
  readonly engine: string;
  readonly nodes: number;
  readonly parts: number;
  readonly evaluations: unknown;
  readonly analysedAt: Date;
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
  /** Its saved analysis (R-291), or null. */
  readonly analysis: ExportedAnalysisRow | null;
}

/** The analysis columns of a left-joined row; null when the game has none. */
function exportedAnalysis(
  row: ExportedGameColumns,
): ExportedAnalysisRow | null {
  const { engine, nodes, parts, evaluations, analysedAt } = row;
  if (
    engine === null ||
    nodes === null ||
    parts === null ||
    analysedAt === null
  )
    return null;
  return { engine, nodes, parts, evaluations, analysedAt };
}

/** All the player's games with their analyses, oldest added first, for the account export. */
export async function exportedGameRows(
  db: Executor,
  playerId: string,
): Promise<ExportedGameRow[]> {
  const rows = exportedGameRowsSchema.parse(
    await db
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
        engine: gameAnalyses.engine,
        nodes: gameAnalyses.nodes,
        parts: gameAnalyses.parts,
        evaluations: gameAnalyses.evaluations,
        analysedAt: gameAnalyses.createdAt,
      })
      .from(importedGames)
      .leftJoin(gameAnalyses, eq(gameAnalyses.gameId, importedGames.id))
      .where(ownedBy(playerId))
      .orderBy(asc(importedGames.createdAt), asc(importedGames.id)),
  );
  // Field by field, so no analysis column lands on the game itself.
  return rows.map((row) => ({
    source: row.source,
    white: row.white,
    black: row.black,
    result: row.result,
    playedOn: row.playedOn,
    event: row.event,
    opening: row.opening,
    side: row.side,
    pgn: row.pgn,
    createdAt: row.createdAt,
    analysis: exportedAnalysis(row),
  }));
}

export async function getImportedGame(
  db: Executor,
  playerId: string,
  id: string,
): Promise<(OpenedGame & { readonly pgn: string }) | undefined> {
  if (!isUuid(id)) return undefined;
  const [row] = openedGameRowsSchema.parse(
    await db
      .select({
        ...columns,
        pgn: importedGames.pgn,
        sourceGameId: importedGames.sourceGameId,
      })
      .from(importedGames)
      .where(and(ownedBy(playerId), eq(importedGames.id, id))),
  );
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
