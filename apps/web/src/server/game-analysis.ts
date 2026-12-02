import 'server-only';
// A game's saved analysis (#473; R-289, R-291 to R-293): read with the
// game, saved once when the Player's browser finishes it. The chess rules
// decide whether an analysis fits the game; the server never runs the
// engine. Every function is scoped to the account, and the db queries
// filter by owner again.
import {
  checkSavedAnalysis,
  checkSavedAnalysisCount,
  checkSavedAnalysisShape,
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  positionEvaluationsSchema,
  refuse,
  type GamePosition,
  type PositionEvaluation,
  type Result,
  type SavedAnalysisCheckRefusal,
} from '@mychess/chess';
import {
  countRateLimited,
  saveAnalysis,
  savedAnalysis,
  type SavedAnalysisStoreRefusal,
} from '@mychess/db';
import {
  ANALYSIS_SAVE_RATE_LIMIT,
  analysisSaveRateKey,
  type Account,
  type RateRefusal,
} from '@mychess/domain';
import { getDb } from './db';

const MALFORMED = 'analysis.malformed';

type TooManySaves = RateRefusal<typeof ANALYSIS_SAVE_RATE_LIMIT.reason>;

interface Malformed {
  readonly reason: typeof MALFORMED;
}

/** Why a submitted analysis is not saved: a message-catalogue key. */
export type SaveGameAnalysisRefusal =
  | SavedAnalysisCheckRefusal
  | SavedAnalysisStoreRefusal
  | TooManySaves
  | Malformed;

export type SaveGameAnalysisAnswer = Result<undefined, SaveGameAnalysisRefusal>;

/** The game an analysis is of: its id and its positions, the start first. */
interface AnalysedGame {
  readonly id: string;
  readonly positions: readonly GamePosition[];
}

/**
 * The saved analysis of one of the account's games, or null. A row that no
 * longer parses, or fails the checks that need no board
 * (checkSavedAnalysisShape: the count, the bounds), counts as none: the
 * Player can analyse again. The board replay of checkSavedAnalysis ran when
 * the row was saved and is not run again: it would cost up to a second a
 * page view. The log says which, never the data.
 */
export async function myGameAnalysis(
  account: Account,
  game: AnalysedGame,
): Promise<readonly PositionEvaluation[] | null> {
  const read = await savedAnalysis(getDb(), account.id, game.id);
  if (read.kind === 'none') return null;
  if (read.kind === 'unreadable') {
    console.error('game analysis: a saved analysis does not parse');
    return null;
  }
  const shaped = checkSavedAnalysisShape(
    game.positions.length,
    read.analysis.evaluations,
  );
  if (!shaped.ok) {
    console.error(
      'game analysis: a saved analysis does not fit its game',
      shaped.refusal.reason,
    );
    return null;
  }
  return shaped.value;
}

/**
 * Counts one save attempt of the account (R-293), saved or refused: the
 * caller counts it first, before it reads the id or the body.
 */
export function countAnalysisSave(
  account: Account,
  now: Date,
): Promise<Result<undefined, TooManySaves>> {
  return countRateLimited(
    getDb(),
    analysisSaveRateKey(account.id),
    ANALYSIS_SAVE_RATE_LIMIT,
    now,
  );
}

/** What the browser sent, for which game, run by which engine, when. */
interface Submission {
  /** The account's own game, loaded by the server, never the client's. */
  readonly game: AnalysedGame;
  readonly evaluations: unknown;
  /** The server's own engine id, never a value from the request. */
  readonly engine: string;
  readonly now: Date;
}

/** Logs why a submission is refused: its reason only, never its data. */
function loggedRefusal<R extends { readonly reason: string }>(
  refusal: R,
): { readonly ok: false; readonly refusal: R } {
  console.error(
    'game analysis: a submitted analysis is refused',
    refusal.reason,
  );
  return { ok: false, refusal };
}

/**
 * The submitted evaluations if they are an analysis of `game`, cheapest
 * first: a list of the right count (checkSavedAnalysisCount, the game's
 * cap included) before one entry is parsed, then the bounded parse, then
 * the chess check over the positions of the game as the server has it.
 */
function checkedSubmission(
  game: AnalysedGame,
  evaluations: unknown,
): Result<
  readonly PositionEvaluation[],
  SavedAnalysisCheckRefusal | Malformed
> {
  if (!Array.isArray(evaluations)) return refuse(MALFORMED);
  const counted = checkSavedAnalysisCount(
    game.positions.length,
    evaluations.length,
  );
  if (!counted.ok) return counted;
  const parsed = positionEvaluationsSchema.safeParse(evaluations);
  if (!parsed.success) return refuse(MALFORMED);
  return checkSavedAnalysis(
    game.positions.map((p) => p.fen),
    parsed.data,
  );
}

/**
 * Saves a finished analysis of one of the account's games (R-291, R-295):
 * refused at once when the game has a usable one already (myGameAnalysis:
 * a row that does not read or fit is replaced), else checked (checkedSubmission)
 * and stored once with the engine, the node budget and the parts it ran
 * at. The caller has counted the attempt (countAnalysisSave) and loaded
 * the game for the session account. The db's saveAnalysis checks only the
 * owner and a save that races, nothing of the evaluations: every caller of
 * it parses, checks and rate-limits first, as this and its action do; it
 * does decide, under the lock, whether the analysis already there is usable.
 */
export async function saveMyGameAnalysis(
  account: Account,
  { game, evaluations, engine, now }: Submission,
): Promise<SaveGameAnalysisAnswer> {
  if ((await myGameAnalysis(account, game)) !== null)
    return refuse('analysis.alreadyAnalysed');
  const checked = checkedSubmission(game, evaluations);
  if (!checked.ok) return loggedRefusal(checked.refusal);
  return saveAnalysis(getDb(), account.id, game.id, {
    record: {
      engine,
      nodes: ENGINE_NODES_PER_POSITION,
      parts: ENGINE_PARTS,
      evaluations: checked.value,
    },
    now,
    positionCount: game.positions.length,
  });
}
