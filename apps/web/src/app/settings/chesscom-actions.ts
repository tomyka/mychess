'use server';

import { revalidatePath } from 'next/cache';
import { ROUTES } from '../../lib/routes';
import {
  checkChesscomCode,
  requestChesscomCode,
  unlinkChesscomAccount,
  type ChesscomLinkOutcome,
  type ChesscomLinkRefusalReason,
} from '../../server/chesscom-link';
import { requireOnboarded } from '../../server/session';

/** What a Chess.com link form shows after a submit (#436). */
export interface ChesscomLinkState {
  readonly refusal?: ChesscomLinkRefusalReason;
}

/** Settings' list beside the screen shows the link too: re-render it all. */
function showEverywhere(): void {
  revalidatePath(ROUTES.home, 'layout');
}

function stateOf(outcome: ChesscomLinkOutcome): ChesscomLinkState {
  if (!outcome.ok) return { refusal: outcome.refusal.reason };
  showEverywhere();
  return {};
}

/** Asks for a code for the typed username (R-314); no rules here. */
export async function requestChesscomCodeAction(
  _previous: ChesscomLinkState,
  form: FormData,
): Promise<ChesscomLinkState> {
  const account = await requireOnboarded();
  return stateOf(
    await requestChesscomCode(account, form.get('username'), new Date()),
  );
}

/** Checks the pending code against the public profile once (R-314). */
export async function checkChesscomCodeAction(): Promise<ChesscomLinkState> {
  const account = await requireOnboarded();
  return stateOf(await checkChesscomCode(account, new Date()));
}

/** Removes the session account's Chess.com link (R-314). */
export async function unlinkChesscomAction(): Promise<void> {
  const account = await requireOnboarded();
  await unlinkChesscomAccount(account);
  showEverywhere();
}
