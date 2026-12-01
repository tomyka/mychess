// The games the fake Lichess serves in games-lichess.spec.ts (#435): short,
// legal, distinct games between invented players, so each is stored once.
// The linked Lichess user is on a known side in each. The spec proves the
// movetext legal with readGames from @mychess/chess.
import type { FakeGame } from './fake-lichess-server';

/** The linked account's Lichess user id: lower case, as Lichess ids it. */
export const LINKED_ID = 'e2erokas';

interface Spec {
  readonly id: string;
  readonly day: string;
  readonly perf: string;
  readonly variant: string;
  readonly rated: boolean;
  readonly opponent: string;
  /** The side the linked user plays. */
  readonly side: 'white' | 'black';
  readonly result: '1-0' | '0-1' | '1/2-1/2';
  readonly moves: string;
}

/** The creation time of a game: noon UTC on its day. */
const createdAtOf = (day: string): number => Date.parse(`${day}T12:00:00Z`);

function pgnOf(spec: Spec): string {
  const white = spec.side === 'white' ? LINKED_ID : spec.opponent;
  const black = spec.side === 'white' ? spec.opponent : LINKED_ID;
  const date = spec.day.replaceAll('-', '.');
  const tags = [
    ['Event', 'Rated game'],
    ['Site', `https://lichess.org/${spec.id}`],
    ['Date', date],
    ['White', white],
    ['Black', black],
    ['Result', spec.result],
    ['UTCDate', date],
    ['UTCTime', '12:00:00'],
    ['Variant', spec.variant === 'standard' ? 'Standard' : 'Chess960'],
  ];
  const head = tags.map(([name, value]) => `[${name ?? ''} "${value ?? ''}"]`);
  return `${head.join('\n')}\n\n${spec.moves} ${spec.result}\n\n`;
}

function gameOf(spec: Spec): FakeGame {
  const white = spec.side === 'white' ? LINKED_ID : spec.opponent;
  const black = spec.side === 'white' ? spec.opponent : LINKED_ID;
  return {
    id: spec.id,
    createdAt: createdAtOf(spec.day),
    perf: spec.perf,
    variant: spec.variant,
    rated: spec.rated,
    white,
    black,
    pgn: pgnOf(spec),
  };
}

const BLITZ_OLD: Spec = {
  id: 'aB3dE5gH',
  day: '2026-11-26',
  perf: 'blitz',
  variant: 'standard',
  rated: true,
  opponent: 'jonasbl',
  side: 'white',
  result: '1-0',
  moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7',
};

const RAPID: Spec = {
  id: 'Zy9xW8vU',
  day: '2026-11-27',
  perf: 'rapid',
  variant: 'standard',
  rated: true,
  opponent: 'eglerap',
  side: 'black',
  result: '1/2-1/2',
  moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7',
};

const BLITZ_MID: Spec = {
  id: 'Qw4eR6tY',
  day: '2026-11-28',
  perf: 'blitz',
  variant: 'standard',
  rated: true,
  opponent: 'mariusbl',
  side: 'white',
  result: '0-1',
  moves: '1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 d5',
};

/** Chess960 by variant, still sent under a wanted speed: the app skips it. */
const CHESS960: Spec = {
  id: 'Lm2nB4vC',
  day: '2026-11-29',
  perf: 'blitz',
  variant: 'chess960',
  rated: true,
  opponent: 'onavar',
  side: 'black',
  result: '1-0',
  moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6',
};

/**
 * A bullet game, which the app never asks for (it asks for blitz, rapid and
 * classical only, as the real API filters): the fake's filter drops it.
 */
const BULLET: Spec = {
  id: 'Bu1l2e3t',
  day: '2026-11-29',
  perf: 'bullet',
  variant: 'standard',
  rated: true,
  opponent: 'vytasbu',
  side: 'white',
  result: '1-0',
  moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5',
};

const NEWER_ONE: Spec = {
  id: 'Nw5rA7bD',
  day: '2026-11-30',
  perf: 'blitz',
  variant: 'standard',
  rated: true,
  opponent: 'giedrenew',
  side: 'black',
  result: '1-0',
  moves: '1. e4 e6 2. d4 d5 3. Nc3 Bb4 4. e5 c5',
};

const NEWER_TWO: Spec = {
  id: 'Nw8sC2eF',
  day: '2026-12-01',
  perf: 'rapid',
  variant: 'standard',
  rated: true,
  opponent: 'tomasnew',
  side: 'white',
  result: '1/2-1/2',
  moves: '1. Nf3 d5 2. g3 Nf6 3. Bg2 g6 4. O-O Bg7',
};

export const OLD_BLITZ: FakeGame = gameOf(BLITZ_OLD);
export const OLD_RAPID: FakeGame = gameOf(RAPID);
export const MID_BLITZ: FakeGame = gameOf(BLITZ_MID);
/** The newest game the first press fetches; it is skipped, not stored. */
export const CHESS960_GAME: FakeGame = gameOf(CHESS960);
const BULLET_GAME: FakeGame = gameOf(BULLET);
export const NEWER_FIRST: FakeGame = gameOf(NEWER_ONE);
/** The newest game of all. */
export const NEWER_LAST: FakeGame = gameOf(NEWER_TWO);

/** What the first press meets: three games to store, one to skip, one never asked. */
export const FIRST_SET: readonly FakeGame[] = [
  OLD_BLITZ,
  OLD_RAPID,
  MID_BLITZ,
  CHESS960_GAME,
  BULLET_GAME,
];

/** The two games that appear later, newer than every game of the first set. */
export const NEWER_SET: readonly FakeGame[] = [NEWER_FIRST, NEWER_LAST];

/** The opponent of the linked user in `game`, as the PGN names them. */
export const opponentOf = (game: FakeGame): string =>
  game.white === LINKED_ID ? game.black : game.white;
