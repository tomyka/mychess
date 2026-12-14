import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_IMPORT_RATE_LIMIT,
  ANALYSIS_SAVE_RATE_LIMIT,
  CHESSCOM_CHECK_RATE_LIMIT,
  FIDE_SEARCH_RATE_LIMIT,
  GAMES_ADD_RATE_LIMIT,
  IMPORT_PREVIEW_RATE_LIMIT,
  IMPORT_RATE_LIMIT,
  MAGIC_LINK_EMAIL_RATE_LIMIT,
  MAGIC_LINK_RATE_LIMIT,
  TRAINING_RATE_LIMIT,
  TRAINING_RESULTS_RATE_LIMIT,
  accountImportRateKey,
  analysisSaveRateKey,
  chesscomCheckRateKey,
  countRequest,
  fideSearchRateKey,
  gamesAddRateKey,
  importPreviewRateKey,
  importRateKey,
  magicLinkEmailRateKey,
  trainingRateKey,
  trainingResultsKey,
  type RateCounter,
  type RateRule,
} from './rate-limit';

const RULE: RateRule<'x.tooMany'> = {
  windowMs: 60_000,
  max: 3,
  reason: 'x.tooMany',
};
const T0 = 1_000_000;

describe('countRequest', () => {
  it('allows a first request and opens a window at it', () => {
    expect(countRequest(undefined, RULE, T0)).toEqual({
      ok: true,
      value: { count: 1, windowStart: T0 },
    });
  });

  it('counts requests within the window up to the maximum, keeping its start', () => {
    const counter = { count: 2, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + 1000)).toEqual({
      ok: true,
      value: { count: 3, windowStart: T0 },
    });
  });

  it('refuses a request over the maximum within the window, naming it', () => {
    const counter = { count: 3, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + RULE.windowMs - 1)).toEqual({
      ok: false,
      refusal: { reason: 'x.tooMany', limit: 3 },
    });
  });

  it('opens a new window once a whole window has passed since its start', () => {
    const counter = { count: 3, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + RULE.windowMs)).toEqual({
      ok: true,
      value: { count: 1, windowStart: T0 + RULE.windowMs },
    });
  });

  it('never refuses a steady pace under the maximum, however long it lasts', () => {
    const rule: RateRule<'x.tooMany'> = { ...RULE, max: 10 };
    let counter: RateCounter | undefined;
    for (let ms = 0; ms < 10 * 60_000; ms += 30_000) {
      const counted = countRequest(counter, rule, T0 + ms);
      if (!counted.ok) throw new Error(`refused at ${String(ms)} ms`);
      counter = counted.value;
    }
    expect(counter).toEqual({ count: 2, windowStart: T0 + 9 * 60_000 });
  });
});

describe('countRequest with a weight', () => {
  it('counts a weighted request as that many, opening a window at it', () => {
    expect(countRequest(undefined, RULE, T0, 3)).toEqual({
      ok: true,
      value: { count: 3, windowStart: T0 },
    });
  });

  it('adds the weight within the window up to the maximum', () => {
    const counter = { count: 1, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + 1000, 2)).toEqual({
      ok: true,
      value: { count: 3, windowStart: T0 },
    });
  });

  it('refuses, without counting, a weight that would pass the maximum', () => {
    const counter = { count: 2, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + 1000, 2)).toEqual({
      ok: false,
      refusal: { reason: 'x.tooMany', limit: 3 },
    });
  });

  it('refuses a weight over the maximum even in a new window', () => {
    expect(countRequest(undefined, RULE, T0, 4)).toEqual({
      ok: false,
      refusal: { reason: 'x.tooMany', limit: 3 },
    });
  });

  it('counts the weight in a new window once the old one has passed', () => {
    const counter = { count: 3, windowStart: T0 };
    expect(countRequest(counter, RULE, T0 + RULE.windowMs, 3)).toEqual({
      ok: true,
      value: { count: 3, windowStart: T0 + RULE.windowMs },
    });
  });
});

describe('the import limits (R-119, R-208)', () => {
  it('allows ten confirms a minute, refused as too many imports', () => {
    expect(IMPORT_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 10,
      reason: 'pgn.tooManyImports',
    });
  });

  it('allows thirty previews a minute, refused as too many previews', () => {
    expect(IMPORT_PREVIEW_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 30,
      reason: 'pgn.tooManyPreviews',
    });
  });

  it('counts previews and confirms apart, per account', () => {
    expect(importRateKey('acc-1')).toBe('pgn-import:acc-1');
    expect(importRateKey('acc-2')).not.toBe(importRateKey('acc-1'));
    expect(importPreviewRateKey('acc-1')).toBe('pgn-preview:acc-1');
    expect(importPreviewRateKey('acc-2')).not.toBe(
      importPreviewRateKey('acc-1'),
    );
    expect(importPreviewRateKey('acc-1')).not.toBe(importRateKey('acc-1'));
  });

  it('limits game uploads to ten a minute per account', () => {
    expect(GAMES_ADD_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 10,
      reason: 'games.tooManyUploads',
    });
    expect(gamesAddRateKey('a')).toBe('games-add:a');
    expect(gamesAddRateKey('b')).not.toBe(gamesAddRateKey('a'));
    expect(gamesAddRateKey('a')).not.toBe(importRateKey('a'));
  });

  it('limits account imports to one a minute per account and source', () => {
    expect(ACCOUNT_IMPORT_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 1,
      reason: 'games.tooManyImports',
    });
    const lichess = accountImportRateKey('lichess', 'a');
    expect(lichess).toBe('lichess-import:a');
    expect(accountImportRateKey('chesscom', 'a')).toBe('chesscom-import:a');
    expect(accountImportRateKey('lichess', 'b')).not.toBe(lichess);
    expect(lichess).not.toBe(gamesAddRateKey('a'));
    expect(lichess).not.toBe(importRateKey('a'));
  });

  it('limits Chess.com code checks to ten a minute per account', () => {
    expect(CHESSCOM_CHECK_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 10,
      reason: 'chesscom.tooManyChecks',
    });
    expect(chesscomCheckRateKey('a')).toBe('chesscom-check:a');
    expect(chesscomCheckRateKey('b')).not.toBe(chesscomCheckRateKey('a'));
    expect(chesscomCheckRateKey('a')).not.toBe(
      accountImportRateKey('chesscom', 'a'),
    );
  });

  it('refuses the thirty-first preview in a minute but not a confirm', () => {
    let previews: RateCounter | undefined;
    for (let i = 0; i < 30; i += 1) {
      const counted = countRequest(previews, IMPORT_PREVIEW_RATE_LIMIT, T0 + i);
      expect(counted.ok).toBe(true);
      if (counted.ok) previews = counted.value;
    }
    expect(countRequest(previews, IMPORT_PREVIEW_RATE_LIMIT, T0 + 30)).toEqual({
      ok: false,
      refusal: { reason: 'pgn.tooManyPreviews', limit: 30 },
    });
    expect(countRequest(undefined, IMPORT_RATE_LIMIT, T0 + 30).ok).toBe(true);
  });
});

describe('the magic-link limit (security A6)', () => {
  it('mails a sign-in link at most three times a minute', () => {
    expect(MAGIC_LINK_RATE_LIMIT).toEqual({ windowMs: 60_000, max: 3 });
  });
});

describe('the magic-link limit per email (#264)', () => {
  it('mails one address a sign-in link at most five times an hour, refused as too many requests', () => {
    expect(MAGIC_LINK_EMAIL_RATE_LIMIT).toEqual({
      windowMs: 3_600_000,
      max: 5,
      reason: 'signIn.error.tooManyRequests',
    });
  });

  // A stand-in digest that shows what was digested.
  const digest = (inbox: string) => `<${inbox}>`;

  it('keys the counter on the digest of the address, never the address itself', () => {
    expect(magicLinkEmailRateKey('a@example.lt', digest)).toBe(
      'magic-link-email:<a@example.lt>',
    );
  });

  it('counts each address on its own', () => {
    expect(magicLinkEmailRateKey('b@example.lt', digest)).not.toBe(
      magicLinkEmailRateKey('a@example.lt', digest),
    );
    expect(magicLinkEmailRateKey('a@example.com', digest)).not.toBe(
      magicLinkEmailRateKey('a@example.lt', digest),
    );
  });

  it.each([
    ['a+1@example.lt', '<a@example.lt>'],
    ['a+news+2@example.lt', '<a@example.lt>'],
    ['a+@example.lt', '<a@example.lt>'],
  ])('counts %s against its inbox with no plus suffix', (email, digested) => {
    expect(magicLinkEmailRateKey(email, digest)).toBe(
      `magic-link-email:${digested}`,
    );
  });

  it('keeps a plus that starts the local part, as it names no suffix', () => {
    expect(magicLinkEmailRateKey('+a@example.lt', digest)).toBe(
      'magic-link-email:<+a@example.lt>',
    );
  });

  it('leaves a plus outside the local part alone', () => {
    expect(magicLinkEmailRateKey('a@ex+ample.lt', digest)).toBe(
      'magic-link-email:<a@ex+ample.lt>',
    );
  });

  it('never shares a key with the import counters', () => {
    expect(magicLinkEmailRateKey('a', digest)).not.toBe(importRateKey('a'));
    expect(magicLinkEmailRateKey('a', digest).startsWith('pgn-import:')).toBe(
      false,
    );
  });
});

describe('TRAINING_RATE_LIMIT', () => {
  it('allows 120 result batches a minute per account (S6, security A6)', () => {
    expect(TRAINING_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 120,
      reason: 'training.tooManyResults',
    });
  });

  it('counts each account under its own key', () => {
    expect(trainingRateKey('a')).toBe('training:a');
  });
});

describe('TRAINING_RESULTS_RATE_LIMIT', () => {
  it('allows 600 results a minute per account, whatever the batches', () => {
    expect(TRAINING_RESULTS_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 600,
      reason: 'training.tooManyResults',
    });
  });

  it('counts each account under its own key, apart from its batches', () => {
    expect(trainingResultsKey('a')).toBe('training-results:a');
    expect(trainingResultsKey('a')).not.toBe(trainingRateKey('a'));
    expect(trainingResultsKey('b')).not.toBe(trainingResultsKey('a'));
  });
});

describe('FIDE_SEARCH_RATE_LIMIT (#316, spec decision 6)', () => {
  it('allows 10 searches a minute per account', () => {
    expect(FIDE_SEARCH_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 10,
      reason: 'fide.tooManySearches',
    });
  });

  it('counts each account under its own key', () => {
    expect(fideSearchRateKey('a')).toBe('fide-search:a');
    expect(fideSearchRateKey('b')).not.toBe(fideSearchRateKey('a'));
  });
});

describe('ANALYSIS_SAVE_RATE_LIMIT (#473, R-293)', () => {
  it('allows 10 analysis saves a minute per account', () => {
    expect(ANALYSIS_SAVE_RATE_LIMIT).toEqual({
      windowMs: 60_000,
      max: 10,
      reason: 'analysis.tooManySaves',
    });
  });

  it('counts each account under its own key, apart from other limits', () => {
    expect(analysisSaveRateKey('a')).toBe('analysis-save:a');
    expect(analysisSaveRateKey('b')).not.toBe(analysisSaveRateKey('a'));
    expect(analysisSaveRateKey('a')).not.toBe(gamesAddRateKey('a'));
  });
});
