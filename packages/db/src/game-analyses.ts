/**
 * Saved game analyses (#473; R-289, R-291): one per Imported game, written
 * once when the Player's browser finishes it, read with the game. Every
 * function is scoped to `playerId`, the session account, never a value from
 * a form (CLAUDE.md, Q26); a malformed id names nothing (isUuid).
 */
import {
  ok,
  positionEvaluationsSchema,
  refuse,
  type PositionEvaluation,
  type Result,
} from '@mychess/chess';
import { and, eq, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { isUuid } from './ids';
import { gameAnalyses, importedGames } from './schema';

export interface AnalysisRecord {
  /** The engine that ran it, such as `stockfish-19.0.1-lite`. */
  readonly engine: string;
  /** Nodes searched per position. */
  readonly nodes: number;
  /** Parts the positions were split into. */
  readonly parts: number;
  /** One per position, by ply, the start first. */
  readonly evaluations: readonly PositionEvaluation[];
}

interface SavedAnalysis extends AnalysisRecord {
  readonly analysedAt: Date;
}

/** A game's saved analysis: none, the analysis, or a row that no longer parses. */
export type SavedAnalysisRead =
  | { readonly kind: 'none' }
  | { readonly kind: 'saved'; readonly analysis: SavedAnalysis }
  | { readonly kind: 'unreadable' };

/** Why the store does not save an analysis: a message-catalogue key. */
export interface SavedAnalysisStoreRefusal {
  readonly reason: 'analysis.alreadyAnalysed' | 'analysis.gameMissing';
}

const NONE = { kind: 'none' } as const;
const GAME_MISSING = 'analysis.gameMissing';

/** A saved row as every read parses it (CLAUDE.md: parse at the edges). */
const savedRowSchema = z.object({
  engine: z.string(),
  nodes: z.number().int(),
  parts: z.number().int(),
  evaluations: positionEvaluationsSchema,
  analysedAt: z.date(),
});

const ownGame = (playerId: string, gameId: string): SQL | undefined =>
  and(
    eq(importedGames.playerAccountId, playerId),
    eq(importedGames.id, gameId),
  );

/** The saved analysis of the player's game `gameId`; none for anyone else's. */
export async function savedAnalysis(
  db: Executor,
  playerId: string,
  gameId: string,
): Promise<SavedAnalysisRead> {
  if (!isUuid(gameId)) return NONE;
  const [row] = await db
    .select({
      engine: gameAnalyses.engine,
      nodes: gameAnalyses.nodes,
      parts: gameAnalyses.parts,
      evaluations: gameAnalyses.evaluations,
      analysedAt: gameAnalyses.createdAt,
    })
    .from(gameAnalyses)
    .innerJoin(importedGames, eq(importedGames.id, gameAnalyses.gameId))
    .where(ownGame(playerId, gameId));
  if (row === undefined) return NONE;
  const parsed = savedRowSchema.safeParse(row);
  return parsed.success
    ? { kind: 'saved', analysis: parsed.data }
    : { kind: 'unreadable' };
}

/**
 * Whether the player's game `gameId` has an analysis saved, readable or
 * not, without reading it: a save can be refused before its body is
 * checked. False for anyone else's game.
 */
export async function hasSavedAnalysis(
  db: Executor,
  playerId: string,
  gameId: string,
): Promise<boolean> {
  if (!isUuid(gameId)) return false;
  const rows = await db
    .select({ gameId: gameAnalyses.gameId })
    .from(gameAnalyses)
    .innerJoin(importedGames, eq(importedGames.id, gameAnalyses.gameId))
    .where(ownGame(playerId, gameId))
    .limit(1);
  return rows.length > 0;
}

/**
 * Saves the analysis of the player's game, once. The game's row is locked
 * first, so a delete of the game waits for it (or it finds no game), then
 * the insert does nothing when an analysis is already there: a second save,
 * racing or later, is refused and the first stays.
 */
export function saveAnalysis(
  db: Executor,
  playerId: string,
  gameId: string,
  { record, now }: { readonly record: AnalysisRecord; readonly now: Date },
): Promise<Result<undefined, SavedAnalysisStoreRefusal>> {
  if (!isUuid(gameId)) return Promise.resolve(refuse(GAME_MISSING));
  return db.transaction(
    async (tx): Promise<Result<undefined, SavedAnalysisStoreRefusal>> => {
      const owned = await tx
        .select({ id: importedGames.id })
        .from(importedGames)
        .where(ownGame(playerId, gameId))
        .for('update');
      if (owned.length === 0) return refuse(GAME_MISSING);
      const inserted = await tx
        .insert(gameAnalyses)
        .values({ gameId, ...record, createdAt: now })
        .onConflictDoNothing()
        .returning({ gameId: gameAnalyses.gameId });
      return inserted.length > 0 ? ok() : refuse('analysis.alreadyAnalysed');
    },
  );
}
