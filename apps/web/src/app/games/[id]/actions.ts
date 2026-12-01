'use server';

import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { ROUTES } from '../../../lib/routes';
import { flipGameSide, removeGame } from '../../../server/imported-games';
import { requireOnboarded } from '../../../server/session';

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

/** Deletes one of the player's games, then goes back to My games. */
export async function deleteGameAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await removeGame(account, parsedId(id)))) notFound();
  redirect(ROUTES.games);
}
