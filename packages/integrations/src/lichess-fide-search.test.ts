import { describe, expect, it } from 'vitest';
import { FIDE_PLAYER_REFUSALS } from './lichess-fide-player';
import {
  FIDE_SEARCH_MAX_HITS,
  lichessFidePlayerSearch,
} from './lichess-fide-search';
import { fakeFetch, never } from './test-support';

const URL = 'https://lichess.org/api/fide/player?q=Testas%20Jonas';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const hit = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  name: `Testas, Jonas ${String(id)}`,
  federation: 'LTU',
  title: 'FM',
  standard: 2301,
  rapid: 2200,
  photo: { small: 'https://example.org/s.webp' },
  ...over,
});

describe('lichessFidePlayerSearch (R-305)', () => {
  it('reads the id, name, federation, title and standard rating of each hit', async () => {
    const fetch = fakeFetch({
      [URL]: json([hit(90000001), hit(90000002, { title: undefined })]),
    });
    const found = await lichessFidePlayerSearch(fetch, 'Testas Jonas', never);
    expect(found).toEqual({
      ok: true,
      value: [
        {
          id: 90000001,
          name: 'Testas, Jonas 90000001',
          federation: 'LTU',
          title: 'FM',
          standardRating: 2301,
        },
        {
          id: 90000002,
          name: 'Testas, Jonas 90000002',
          federation: 'LTU',
          title: null,
          standardRating: 2301,
        },
      ],
    });
    expect(fetch.calls[0]?.init.redirect).toBe('error');
  });

  it('keeps the best hits only', async () => {
    const many = Array.from({ length: 30 }, (_, i) => hit(90000100 + i));
    const found = await lichessFidePlayerSearch(
      fakeFetch({ [URL]: json(many) }),
      'Testas Jonas',
      never,
    );
    expect(found.ok && found.value).toHaveLength(FIDE_SEARCH_MAX_HITS);
    expect(found.ok && found.value[0]?.id).toBe(90000100);
  });

  it('drops an entry that does not parse and keeps the rest', async () => {
    const found = await lichessFidePlayerSearch(
      fakeFetch({
        [URL]: json([
          hit(0),
          { id: 'x' },
          hit(90000003, { federation: 'lt' }),
          hit(90000004),
        ]),
      }),
      'Testas Jonas',
      never,
    );
    expect(found.ok && found.value.map((h) => h.id)).toEqual([90000004]);
  });

  it('gives no hits for an empty answer', async () => {
    await expect(
      lichessFidePlayerSearch(
        fakeFetch({ [URL]: json([]) }),
        'Testas Jonas',
        never,
      ),
    ).resolves.toEqual({ ok: true, value: [] });
  });

  it('refuses an answer that is not a list', async () => {
    await expect(
      lichessFidePlayerSearch(
        fakeFetch({ [URL]: json({ error: 'x' }) }),
        'Testas Jonas',
        never,
      ),
    ).resolves.toEqual({
      ok: false,
      refusal: { reason: FIDE_PLAYER_REFUSALS.invalid },
    });
  });

  it('is unavailable on an error status', async () => {
    await expect(
      lichessFidePlayerSearch(
        fakeFetch({ [URL]: json([], 500) }),
        'Testas Jonas',
        never,
      ),
    ).resolves.toEqual({
      ok: false,
      refusal: { reason: FIDE_PLAYER_REFUSALS.unavailable },
    });
  });

  it('is unavailable when the request fails, without keeping its error', async () => {
    const failing = () => Promise.reject(new Error(URL));
    await expect(
      lichessFidePlayerSearch(failing, 'Testas Jonas', never),
    ).resolves.toEqual({
      ok: false,
      refusal: { reason: FIDE_PLAYER_REFUSALS.unavailable },
    });
  });

  it('throws for a query out of range, without naming it', async () => {
    const fetch = fakeFetch({});
    await expect(lichessFidePlayerSearch(fetch, '', never)).rejects.toThrow(
      'out of range',
    );
    await expect(
      lichessFidePlayerSearch(fetch, 'x'.repeat(101), never),
    ).rejects.toThrow('out of range');
    expect(fetch.calls).toHaveLength(0);
  });
});
