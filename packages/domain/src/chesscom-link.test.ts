import { describe, expect, it } from 'vitest';
import {
  CHESSCOM_CODE_MINUTES,
  canRequestChesscomCode,
  chesscomAccountId,
  chesscomCodeExpiry,
  decideChesscomLink,
  liveChesscomCode,
  newChesscomCode,
  parseChesscomUsername,
  type PendingChesscomCode,
} from './chesscom-link';

const NOW = new Date('2026-12-14T10:00:00Z');

const pending: PendingChesscomCode = {
  username: 'Rokas_P',
  code: 'mychess-ab3cd5ef',
  expiresAt: new Date('2026-12-14T10:30:00Z'),
};

describe('newChesscomCode (R-314)', () => {
  it('is mychess- and eight characters, each the pick of the alphabet', () => {
    const picks: number[] = [];
    const code = newChesscomCode((n) => {
      picks.push(n);
      return picks.length - 1;
    });
    expect(code).toBe('mychess-abcdefgh');
    expect(picks).toEqual(Array.from({ length: 8 }, () => 31));
  });

  it('uses no character anyone mistakes for another', () => {
    const codes = Array.from({ length: 31 }, (_, i) =>
      newChesscomCode(() => i),
    );
    const alphabet = codes.map((code) => code.slice(-1)).join('');
    expect(alphabet).toBe('abcdefghjkmnpqrstuvwxyz23456789');
    expect(alphabet).not.toMatch(/[ilo01]/);
  });
});

describe('chesscomCodeExpiry', () => {
  it('is thirty minutes on', () => {
    expect(CHESSCOM_CODE_MINUTES).toBe(30);
    expect(chesscomCodeExpiry(NOW)).toEqual(new Date('2026-12-14T10:30:00Z'));
  });
});

describe('parseChesscomUsername', () => {
  it.each([
    ['Rokas_P', 'Rokas_P'],
    ['  hikaru  ', 'hikaru'],
    ['a-b', 'a-b'],
    ['x'.repeat(50), 'x'.repeat(50)],
  ])('takes %j as %j', (raw, username) => {
    expect(parseChesscomUsername(raw)).toEqual({ ok: true, value: username });
  });

  it.each(['', '   ', 'a b', 'a/b', 'tëstas', 'x'.repeat(51), null, 5])(
    'refuses %j',
    (raw) => {
      expect(parseChesscomUsername(raw)).toEqual({
        ok: false,
        refusal: { reason: 'chesscom.usernameInvalid' },
      });
    },
  );
});

describe('chesscomAccountId', () => {
  it('is the username in lower case, as Chess.com usernames are case-insensitive', () => {
    expect(chesscomAccountId('Rokas_P')).toBe('rokas_p');
  });
});

describe('canRequestChesscomCode', () => {
  it('lets a player with no Chess.com account ask for a code', () => {
    expect(canRequestChesscomCode(false)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('refuses a player who has one: one Chess.com account each', () => {
    expect(canRequestChesscomCode(true)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.alreadyLinked' },
    });
  });
});

describe('liveChesscomCode', () => {
  it('is the pending code before it expires', () => {
    expect(liveChesscomCode(pending, NOW)).toEqual({
      ok: true,
      value: pending,
    });
  });

  it.each([
    ['none was asked for', null, NOW],
    ['it expired', pending, new Date('2026-12-14T10:30:00Z')],
  ])('is no code when %s', (_case, code, now) => {
    expect(liveChesscomCode(code, now)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.noCode' },
    });
  });
});

describe('decideChesscomLink (R-314)', () => {
  it.each([
    ['holding just the code', 'mychess-ab3cd5ef'],
    ['holding the code among other words', 'Vilnius mychess-ab3cd5ef LT'],
    ['in capitals, with spaces round it', '  MYCHESS-AB3CD5EF  '],
  ])('links the account when the Location is %s', (_case, location) => {
    expect(
      decideChesscomLink(pending, { username: 'rokas_p', location }),
    ).toEqual({
      ok: true,
      value: { accountId: 'rokas_p', username: 'rokas_p' },
    });
  });

  it('keeps the username as the profile writes it, for showing', () => {
    const linked = decideChesscomLink(pending, {
      username: 'Rokas_P',
      location: 'mychess-ab3cd5ef',
    });
    expect(linked.ok && linked.value).toEqual({
      accountId: 'rokas_p',
      username: 'Rokas_P',
    });
  });

  it.each([
    ['no Location', 'Rokas_P', null],
    ['a Location without the code', 'Rokas_P', 'Vilnius'],
    ['part of the code', 'Rokas_P', 'mychess-ab3cd5e'],
    ['the code of another account', 'Kitas', 'mychess-ab3cd5ef'],
  ])('refuses %s', (_case, username, location) => {
    expect(decideChesscomLink(pending, { username, location })).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.codeNotFound' },
    });
  });
});
