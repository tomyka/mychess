// The contract with the real Lichess user-games endpoint, run on demand only,
// never in the gate (tests do not call the network):
//   MYCHESS_CONTRACT=1 pnpm --filter @mychess/integrations test lichess-user-games.contract
// It makes two requests: two public games of a well-known account, and an
// account that does not exist.
import { describe, expect, it } from 'vitest';
import { lichessUserGames, type Fetch } from './index';

const enabled = process.env['MYCHESS_CONTRACT'] === '1';

const realFetch: Fetch = (url, init) => fetch(url, init);

/** The account of a world champion, with many public rated games. */
const BUSY_ACCOUNT = 'drnykterstein';

/** Lichess ids are at most 30 characters; this one was never registered. */
const MISSING_ACCOUNT = 'mychess-contract-no-such-user';

describe.runIf(enabled)('Lichess user games contract', () => {
  it('reads the newest rated games of a public account', async () => {
    const result = await lichessUserGames({
      fetch: realFetch,
      id: BUSY_ACCOUNT,
      since: null,
      max: 2,
      perfTypes: ['blitz', 'rapid', 'classical'],
      signal: AbortSignal.timeout(30_000),
    });
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.dropped).toBe(0);
    expect(result.value.games.length).toBeGreaterThan(0);
    expect(result.value.games.length).toBeLessThanOrEqual(2);
    for (const game of result.value.games) {
      expect(game.rated).toBe(true);
      expect(game.pgn).toContain('[Site "https://lichess.org/');
      expect([game.whiteId, game.blackId]).toContain(BUSY_ACCOUNT);
    }
  }, 30_000);

  it('refuses an account that does not exist', async () => {
    const result = await lichessUserGames({
      fetch: realFetch,
      id: MISSING_ACCOUNT,
      since: null,
      max: 1,
      perfTypes: ['blitz', 'rapid', 'classical'],
      signal: AbortSignal.timeout(15_000),
    });
    expect(result).toEqual({
      ok: false,
      refusal: { reason: 'lichess.userNotFound' },
    });
  }, 15_000);
});
