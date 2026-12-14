// The contract with the real Chess.com public API, run on demand only, never
// in the gate (tests do not call the network):
//   MYCHESS_CONTRACT=1 pnpm --filter @mychess/integrations test chesscom.contract
// It reads a well-known account's profile and newest month, and a username
// that does not exist.
import { describe, expect, it } from 'vitest';
import { chesscomGames, chesscomProfile, type Fetch } from './index';

const enabled = process.env['MYCHESS_CONTRACT'] === '1';

const realFetch: Fetch = (url, init) => fetch(url, init);

/** A world champion's account, with many public games. */
const BUSY_ACCOUNT = 'MagnusCarlsen';

const MISSING_ACCOUNT = 'mychess-contract-no-such-user';

describe.runIf(enabled)('Chess.com contract', () => {
  it('reads the profile of a public account', async () => {
    const result = await chesscomProfile({
      fetch: realFetch,
      username: BUSY_ACCOUNT,
      signal: AbortSignal.timeout(15_000),
    });
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.username.toLowerCase()).toBe('magnuscarlsen');
    expect(result.value.playerId).toBeGreaterThan(0);
  }, 15_000);

  it('reads the newest games of a public account', async () => {
    const result = await chesscomGames({
      fetch: realFetch,
      username: BUSY_ACCOUNT,
      since: Date.now() - 365 * 24 * 60 * 60 * 1000,
      max: 1,
      wanted: () => true,
      signal: AbortSignal.timeout(60_000),
    });
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.dropped).toBe(0);
    for (const game of result.value.games) {
      expect(game.url).toMatch(/^https:\/\/www\.chess\.com\/game\//);
    }
  }, 60_000);

  it('refuses a username that does not exist', async () => {
    const result = await chesscomProfile({
      fetch: realFetch,
      username: MISSING_ACCOUNT,
      signal: AbortSignal.timeout(15_000),
    });
    expect(result).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.userNotFound' },
    });
  }, 15_000);
});
