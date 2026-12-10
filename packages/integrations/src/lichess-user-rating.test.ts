import { describe, expect, it } from 'vitest';
import { LichessUserIdError } from './lichess-user-games';
import { lichessUserRating } from './lichess-user-rating';
import { fakeFetch, never, stalledResponse } from './test-support';

const URL = 'https://lichess.org/api/user/testas';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ask = (response: Response | Error, id = 'testas') => {
  const fetch =
    response instanceof Error
      ? () => Promise.reject(response)
      : fakeFetch({ [URL]: response });
  return lichessUserRating({ fetch, id, signal: never });
};

describe('lichessUserRating', () => {
  it('reads the highest settled classical or rapid rating', async () => {
    const fetch = fakeFetch({
      [URL]: json({
        id: 'testas',
        perfs: {
          blitz: { rating: 2400, games: 900 },
          rapid: { rating: 1850, games: 40 },
          classical: { rating: 1910, games: 12 },
        },
      }),
    });
    await expect(
      lichessUserRating({ fetch, id: 'testas', signal: never }),
    ).resolves.toEqual({ ok: true, value: 1910 });
    expect(fetch.calls[0]?.init.redirect).toBe('error');
  });

  it('skips a provisional rating and a perf that is not a rating', async () => {
    await expect(
      ask(
        json({
          perfs: {
            rapid: { rating: 2300, prov: true },
            classical: { rating: 'high' },
          },
        }),
      ),
    ).resolves.toEqual({ ok: true, value: null });
  });

  it('has no rating for an account that never played a slow game', async () => {
    await expect(
      ask(json({ perfs: { blitz: { rating: 1500 } } })),
    ).resolves.toEqual({ ok: true, value: null });
  });

  it('keeps the blitz rating out of the suggestion', async () => {
    await expect(
      ask(
        json({ perfs: { blitz: { rating: 2600 }, rapid: { rating: 1300 } } }),
      ),
    ).resolves.toEqual({ ok: true, value: 1300 });
  });

  it('refuses a user Lichess does not know', async () => {
    await expect(ask(json({}, 404))).resolves.toEqual({
      ok: false,
      refusal: { reason: 'lichess.userNotFound' },
    });
  });

  it.each([
    ['a server error', json({}, 500)],
    ['a network error', new Error('down')],
    ['an answer without perfs', json({ id: 'testas' })],
    ['an answer that is not JSON', new Response('<html>')],
  ])('refuses as unavailable for %s', async (_name, response) => {
    await expect(ask(response)).resolves.toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses an answer past its size cap', async () => {
    const huge = 'x'.repeat(600 * 1024);
    await expect(ask(new Response(huge))).resolves.toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses as unavailable when the signal aborts the read', async () => {
    const abort = new AbortController();
    const { response } = stalledResponse();
    const pending = lichessUserRating({
      fetch: fakeFetch({ [URL]: response }),
      id: 'testas',
      signal: abort.signal,
    });
    abort.abort();
    await expect(pending).resolves.toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('throws for an id Lichess would not issue, naming none', async () => {
    await expect(ask(json({}), 'Bad Id')).rejects.toBeInstanceOf(
      LichessUserIdError,
    );
  });

  it('throws for an invalid base URL', async () => {
    await expect(
      lichessUserRating({
        fetch: fakeFetch({}),
        id: 'testas',
        signal: never,
        baseUrl: 'ftp://lichess.org',
      }),
    ).rejects.toBeInstanceOf(RangeError);
  });

  it('asks the configured origin', async () => {
    const fetch = fakeFetch({
      'http://127.0.0.1:9/api/user/testas': json({
        perfs: { rapid: { rating: 1500 } },
      }),
    });
    await expect(
      lichessUserRating({
        fetch,
        id: 'testas',
        signal: never,
        baseUrl: 'http://127.0.0.1:9',
      }),
    ).resolves.toEqual({ ok: true, value: 1500 });
  });
});
