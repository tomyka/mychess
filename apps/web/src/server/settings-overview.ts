import 'server-only';
// What Settings' list shows on each row (#485): the training pace and its
// reviews a day, the display name, the sign-in methods, the linked
// Chess.com username (#436), how many coaches,
// and whether Coach mode is on; and whether the Lichess notice is due
// (R-90). Read once per request: the list and the page beside it share it.
import { paceOf, type PaceChoice } from '@mychess/chess';
import { playerCoaches, readChesscomLink, trainingSettings } from '@mychess/db';
import { isCoach, type Provider } from '@mychess/domain';
import { cache } from 'react';
import { getDb } from './db';
import { showLichessUnlinked } from './lichess-unlinked';
import { linkedProviders } from './provider-links';
import { requireOnboarded } from './session';

/** Settings' list, as its rows show it. */
export interface SettingsOverview {
  readonly displayName: string;
  readonly pace: PaceChoice;
  readonly reviewBudget: number;
  /** The providers linked to the account; email always works besides. */
  readonly providers: readonly Provider[];
  /** The linked Chess.com username (#436), as Chess.com writes it; null when none. */
  readonly chesscom: string | null;
  readonly coaches: number;
  readonly isCoach: boolean;
  /** Whether to say Lichess was disconnected for security (R-90). */
  readonly lichessUnlinked: boolean;
}

/** The session account's Settings list; signed-out or new accounts are sent on. */
export const settingsOverview = cache(async (): Promise<SettingsOverview> => {
  const account = await requireOnboarded();
  const [links, coaches, training, chesscom] = await Promise.all([
    linkedProviders(),
    playerCoaches(getDb(), account.id),
    trainingSettings(getDb(), account.id),
    readChesscomLink(getDb(), account.id),
  ]);
  return {
    displayName: account.displayName,
    pace: paceOf(training.settings),
    reviewBudget: training.settings.reviewBudget,
    providers: links.map((link) => link.provider),
    chesscom: chesscom?.username ?? null,
    coaches: coaches.length,
    isCoach: isCoach(account),
    lichessUnlinked: await showLichessUnlinked(account.id, links),
  };
});
