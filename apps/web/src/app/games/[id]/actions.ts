'use server';

import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { ROUTES } from '../../../lib/routes';
import {
  countAnalysisSave,
  saveMyGameAnalysis,
  type SaveGameAnalysisAnswer,
} from '../../../server/game-analysis';
import {
  flipGameSide,
  myGame,
  removeGame,
  switchGamePlayed,
} from '../../../server/imported-games';
import { requireOnboarded } from '../../../server/session';
import { ENGINE_ID } from '../../engine/stockfish-engine';

/** A game id from the page; anything else is a game that is not there. */
const idSchema = z.uuid();

/** The id, or the 404 of a game that cannot exist. */
function parsedId(id: string): string {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();
  return parsed.data;
}

/** Turns the player's side of one of their games (White to Black or back). */
export async function flipGameSideAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await flipGameSide(account, parsedId(id)))) notFound();
}

/** Switches where one of the player's games was played (#486). */
export async function switchGamePlayedAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await switchGamePlayed(account, parsedId(id)))) notFound();
}

/** Deletes one of the player's games, then goes back to My games. */
export async function deleteGameAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await removeGame(account, parsedId(id)))) notFound();
  redirect(ROUTES.games);
}

/**
 * Saves the finished analysis of one of the player's games, once (R-289,
 * R-291): the server checks it fits the game as the server has it and
 * stores it; it never runs the engine. Every attempt of the session
 * account is counted first (R-293), before the id or the body is read; a
 * game that is not theirs is a 404. The engine, its node budget and parts
 * are the server's own constants, never values from the request. The body
 * is bounded by the server actions' 3 MB limit (next.config.ts).
 */
export async function saveGameAnalysisAction(
  id: string,
  evaluations: unknown,
): Promise<SaveGameAnalysisAnswer> {
  const account = await requireOnboarded();
  const now = new Date();
  const counted = await countAnalysisSave(account, now);
  if (!counted.ok) return counted;
  const game = await myGame(account, parsedId(id));
  if (game === null) notFound();
  return saveMyGameAnalysis(account, {
    game,
    evaluations,
    engine: ENGINE_ID,
    now,
  });
}
