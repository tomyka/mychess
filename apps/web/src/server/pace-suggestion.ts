import 'server-only';
// The pace suggested at onboarding (#482, R-306): from the rating of the
// Lichess account the player signed in with, never from another person's
// account (R-191). Best effort: no link, no rating or a Lichess that does
// not answer in time is no suggestion, and onboarding goes on without one.
import { paceForRating, type PaceId } from '@mychess/chess';
import { LichessUserIdError, lichessUserRating } from '@mychess/integrations';
import { readWebEnv } from './env';
import { lichessUsername } from './provider-links';

/** The longest the onboarding screen waits for Lichess, in milliseconds. */
const FETCH_TIMEOUT_MS = 3_000;

/** The network: the client builds every URL from its checked origin. */
const network = (url: string, init: RequestInit): Promise<Response> =>
  fetch(url, init);

/** The pace for the signed-in account's Lichess rating, or null. */
export async function suggestedPace(): Promise<PaceId | null> {
  const username = await lichessUsername();
  if (username === null) return null;
  const { LICHESS_API_URL } = readWebEnv();
  try {
    const result = await lichessUserRating({
      fetch: network,
      id: username,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      ...(LICHESS_API_URL === undefined ? {} : { baseUrl: LICHESS_API_URL }),
    });
    if (!result.ok || result.value === null) return null;
    return paceForRating(result.value);
  } catch (error) {
    if (error instanceof LichessUserIdError) return null;
    throw error;
  }
}
