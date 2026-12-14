// The account export's read of the player's games (#434, #474): keyset
// pages, so an account at the game limits is never loaded in one query.
import type { Side } from '@mychess/chess';
import type { GamePlayed, GameResult, GameSource } from '@mychess/domain';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { gameFields, ownedBy } from './imported-games';
import { notedMove } from './export-values';
import { gameAnalyses, gameDeviations, importedGames } from './schema';

const exportedGameRowsSchema = z.array(
  z.object({
    ...gameFields,
    id: z.string(),
    cursorAt: z.string(),
    pgn: z.string(),
    engine: z.string().nullable(),
    nodes: z.number().int().nullable(),
    parts: z.number().int().nullable(),
    // As stored: the export hands the person their data, never refuses it.
    evaluations: z.json(),
    analysedAt: z.date().nullable(),
    deviations: z.array(
      z.object({
        moveKey: z.string(),
        played: z.string(),
        lapsed: z.boolean(),
        appliedAt: z.coerce.date(),
      }),
    ),
  }),
);

/**
 * A real-game mistake applied from the game (R-315): the repertoire move,
 * the move played instead, whether it lapsed the Review, and when.
 */
interface ExportedDeviation {
  readonly position: string;
  readonly san: string;
  readonly played: string;
  readonly lapsed: boolean;
  readonly appliedAt: string;
}

/** The game's applied mistakes as one JSON array, in move-key order. */
const deviationsOf = sql`coalesce((select json_agg(json_build_object('moveKey', ${gameDeviations.moveKey}, 'played', ${gameDeviations.playedSan}, 'lapsed', ${gameDeviations.lapsed}, 'appliedAt', ${gameDeviations.createdAt}) order by ${gameDeviations.moveKey}) from ${gameDeviations} where ${gameDeviations.gameId} = ${importedGames.id}), '[]'::json)`;

type ExportedGameColumns = z.infer<typeof exportedGameRowsSchema>[number];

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
  /** `YYYY-MM-DD`, or null. */
  readonly playedOn: string | null;
  readonly event: string;
  readonly opening: string | null;
  readonly side: Side;
  /** Online or over the board (#486). */
  readonly played: GamePlayed;
  readonly pgn: string;
  readonly createdAt: Date;
  /** Its saved analysis (R-291), or null. */
  readonly analysis: ExportedAnalysisRow | null;
  /** The real-game mistakes applied from it (R-315). */
  readonly deviations: readonly ExportedDeviation[];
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

/** Games read per query by the account export: a bounded page, never every game at once (#474). */
const EXPORT_GAME_PAGE = 100;

/**
 * Where the previous page stopped: the last game's added time as Postgres
 * text, so the microseconds survive the round trip, and its id.
 */
interface ExportCursor {
  readonly at: string;
  readonly id: string;
}

const afterCursor = (cursor: ExportCursor | null): SQL | undefined =>
  cursor === null
    ? undefined
    : sql`(${importedGames.createdAt}, ${importedGames.id}) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)`;

/** Field by field, so no analysis column lands on the game itself. */
const exportedGameRow = (row: ExportedGameColumns): ExportedGameRow => ({
  source: row.source,
  white: row.white,
  black: row.black,
  result: row.result,
  playedOn: row.playedOn,
  event: row.event,
  opening: row.opening,
  side: row.side,
  played: row.played,
  pgn: row.pgn,
  createdAt: row.createdAt,
  analysis: exportedAnalysis(row),
  deviations: row.deviations.map((d) => ({
    ...notedMove(d.moveKey),
    played: d.played,
    lapsed: d.lapsed,
    appliedAt: d.appliedAt.toISOString(),
  })),
});

async function exportedGamePage(
  db: Executor,
  playerId: string,
  cursor: ExportCursor | null,
  pageSize: number,
): Promise<ExportedGameColumns[]> {
  return exportedGameRowsSchema.parse(
    await db
      .select({
        id: importedGames.id,
        cursorAt: sql<string>`${importedGames.createdAt}::text`,
        source: importedGames.source,
        white: importedGames.white,
        black: importedGames.black,
        result: importedGames.result,
        playedOn: importedGames.playedOn,
        event: importedGames.event,
        opening: importedGames.opening,
        side: importedGames.side,
        played: importedGames.played,
        pgn: importedGames.pgn,
        createdAt: importedGames.createdAt,
        engine: gameAnalyses.engine,
        nodes: gameAnalyses.nodes,
        parts: gameAnalyses.parts,
        evaluations: gameAnalyses.evaluations,
        analysedAt: gameAnalyses.createdAt,
        deviations: deviationsOf,
      })
      .from(importedGames)
      .leftJoin(gameAnalyses, eq(gameAnalyses.gameId, importedGames.id))
      .where(and(ownedBy(playerId), afterCursor(cursor)))
      .orderBy(asc(importedGames.createdAt), asc(importedGames.id))
      .limit(pageSize),
  );
}

/**
 * All the player's games with their analyses, oldest added first, for the
 * account export, read in keyset pages of `pageSize` so no query holds every
 * game in memory (#474).
 */
export async function* exportedGameRows(
  db: Executor,
  playerId: string,
  pageSize: number = EXPORT_GAME_PAGE,
): AsyncGenerator<ExportedGameRow> {
  let cursor: ExportCursor | null = null;
  for (;;) {
    const page = await exportedGamePage(db, playerId, cursor, pageSize);
    yield* page.map(exportedGameRow);
    const last = page.at(-1);
    if (last === undefined || page.length < pageSize) return;
    cursor = { at: last.cursorAt, id: last.id };
  }
}
