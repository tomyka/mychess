// @vitest-environment node
import { LichessUserIdError } from '@mychess/integrations';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { suggestedPace } from './pace-suggestion';

const lichess = vi.hoisted(() => ({
  username: vi.fn<() => Promise<string | null>>(),
  rating:
    vi.fn<
      (request: {
        id: string;
        signal: AbortSignal;
        baseUrl?: string;
      }) => Promise<unknown>
    >(),
  env: vi.fn<() => { LICHESS_API_URL?: string }>(),
}));

vi.mock('./provider-links', () => ({ lichessUsername: lichess.username }));
vi.mock('./env', () => ({ readWebEnv: lichess.env }));
vi.mock('@mychess/integrations', async (original) => ({
  ...(await original<typeof import('@mychess/integrations')>()),
  lichessUserRating: lichess.rating,
}));

const rated = (value: number | null) => ({ ok: true, value });

beforeEach(() => {
  lichess.username.mockReset().mockResolvedValue('rokasp');
  lichess.rating.mockReset().mockResolvedValue(rated(1650));
  lichess.env.mockReset().mockReturnValue({});
});

describe('suggestedPace (R-306)', () => {
  it.each([
    [1200, 'gentle'],
    [1650, 'steady'],
    [2100, 'intensive'],
  ])('suggests for a rating of %i the %s pace', async (rating, pace) => {
    lichess.rating.mockResolvedValue(rated(rating));
    await expect(suggestedPace()).resolves.toBe(pace);
  });

  it('asks Lichess for the linked account only, within a short wait', async () => {
    await suggestedPace();
    const request = lichess.rating.mock.calls[0]?.[0];
    expect(request?.id).toBe('rokasp');
    expect(request?.signal.aborted).toBe(false);
    expect(request).not.toHaveProperty('baseUrl');
  });

  it('asks the configured Lichess origin', async () => {
    lichess.env.mockReturnValue({ LICHESS_API_URL: 'http://127.0.0.1:4010' });
    await suggestedPace();
    expect(lichess.rating.mock.calls[0]?.[0].baseUrl).toBe(
      'http://127.0.0.1:4010',
    );
  });

  it('suggests nothing without a linked Lichess account, asking nobody', async () => {
    lichess.username.mockResolvedValue(null);
    await expect(suggestedPace()).resolves.toBeNull();
    expect(lichess.rating).not.toHaveBeenCalled();
  });

  it('suggests nothing when the account has no slow rating', async () => {
    lichess.rating.mockResolvedValue(rated(null));
    await expect(suggestedPace()).resolves.toBeNull();
  });

  it('suggests nothing when Lichess refuses', async () => {
    lichess.rating.mockResolvedValue({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
    await expect(suggestedPace()).resolves.toBeNull();
  });

  it('suggests nothing for a stored id Lichess would not issue', async () => {
    lichess.rating.mockRejectedValue(new LichessUserIdError());
    await expect(suggestedPace()).resolves.toBeNull();
  });

  it('lets a configuration error through', async () => {
    lichess.rating.mockRejectedValue(new RangeError('bad base URL'));
    await expect(suggestedPace()).rejects.toBeInstanceOf(RangeError);
  });
});
