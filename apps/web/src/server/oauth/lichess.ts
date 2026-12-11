// Better Auth's Lichess profile adapter (R-83, #455): the client that asks
// Lichess is packages/integrations' lichessIdentity; this maps its answer
// to the profile Better Auth expects.
import { lichessIdentity, type Fetch } from '@mychess/integrations';

// Open to more fields, as Better Auth's generic OAuth profile type is.
interface LichessProfile extends Record<string, unknown> {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly emailVerified: false;
}

export type LichessUserInfo = (tokens: {
  accessToken?: string | undefined;
}) => Promise<LichessProfile | null>;

const TIMEOUT_MS = 10_000;

/**
 * The Lichess identity behind an access token (scope `email:read`, R-83).
 * Lichess does not say the email is verified, so it is reported unverified;
 * the domain's sign-in rules (`decideProviderJoin`) keep it from joining an
 * existing account by email (R-69, R-83). A refusal is null, which Better
 * Auth turns into a failed sign-in; the log keeps only that it happened.
 */
export function lichessUserInfo(fetchImpl: Fetch = fetch): LichessUserInfo {
  return async (tokens) => {
    if (tokens.accessToken === undefined) return null;
    const read = await lichessIdentity({
      fetch: fetchImpl,
      accessToken: tokens.accessToken,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!read.ok) {
      console.error('lichess sign-in: identity', read.refusal.reason);
      return null;
    }
    const { id, username, email } = read.value;
    return { id, name: username, email, emailVerified: false };
  };
}
