// The player and the games the fake Chess.com serves in
// games-chesscom.spec.ts (#436): short, legal, distinct games between
// invented players, so each is stored once. The games end a few days before
// the run, so they always fall in the twelve-month window (R-296). The spec
// proves the movetext legal with readGames from @mychess/chess.
import type { FakeChesscomGame } from './fake-chesscom-server';

/** The Chess.com username the journey links, as the player types it. */
export const CHESSCOM_USERNAME = 'E2E_Rokas';

/** Where a game lives on Chess.com: the stored id and the game page's link. */
const urlOf = (id: string): string => `https://www.chess.com/game/live/${id}`;

interface Spec {
  readonly id: string;
  readonly daysAgo: number;
  readonly timeClass: string;
  readonly timeControl: string;
  readonly rated: boolean;
  readonly opponent: string;
  readonly side: 'white' | 'black';
  readonly result: '1-0' | '0-1' | '1/2-1/2';
  readonly moves: string;
}

const DAY_MS = 86_400_000;

/** Noon UTC, `days` days before the run. */
function endTimeOf(days: number): number {
  const noon = new Date();
  noon.setUTCHours(12, 0, 0, 0);
  return noon.getTime() - days * DAY_MS;
}

function pgnOf(spec: Spec, white: string, black: string): string {
  const date = new Date(endTimeOf(spec.daysAgo))
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', '.');
  const tags = [
    ['Event', 'Live Chess'],
    ['Site', 'Chess.com'],
    ['Date', date],
    ['White', white],
    ['Black', black],
    ['Result', spec.result],
    ['TimeControl', spec.timeControl],
    ['Link', urlOf(spec.id)],
  ];
  const head = tags.map(([name, value]) => `[${name ?? ''} "${value ?? ''}"]`);
  return `${head.join('\n')}\n\n${spec.moves} ${spec.result}\n`;
}

function gameOf(spec: Spec): FakeChesscomGame {
  const white = spec.side === 'white' ? CHESSCOM_USERNAME : spec.opponent;
  const black = spec.side === 'white' ? spec.opponent : CHESSCOM_USERNAME;
  return {
    url: urlOf(spec.id),
    endTime: endTimeOf(spec.daysAgo),
    rated: spec.rated,
    rules: 'chess',
    timeClass: spec.timeClass,
    timeControl: spec.timeControl,
    white,
    black,
    pgn: pgnOf(spec, white, black),
  };
}

/** A rated blitz game: 3+2. */
export const OLD_BLITZ = gameOf({
  id: '900000001',
  daysAgo: 6,
  timeClass: 'blitz',
  timeControl: '180+2',
  rated: true,
  opponent: 'JonasCC',
  side: 'white',
  result: '1-0',
  moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7',
});

/** A rated rapid game: 10+0. */
export const OLD_RAPID = gameOf({
  id: '900000002',
  daysAgo: 5,
  timeClass: 'rapid',
  timeControl: '600',
  rated: true,
  opponent: 'EgleCC',
  side: 'black',
  result: '1/2-1/2',
  moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7',
});

/** A bullet game: fetched, and left out by the speed rule (R-312). */
const BULLET = gameOf({
  id: '900000003',
  daysAgo: 5,
  timeClass: 'bullet',
  timeControl: '60',
  rated: true,
  opponent: 'VytasCC',
  side: 'white',
  result: '1-0',
  moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6',
});

/** An unrated blitz game: fetched, and left out. */
const UNRATED = gameOf({
  id: '900000004',
  daysAgo: 4,
  timeClass: 'blitz',
  timeControl: '300',
  rated: false,
  opponent: 'OnaCC',
  side: 'black',
  result: '0-1',
  moves: '1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 d5',
});

/** What the first press brings: two stored, two left out. */
export const FIRST_SET: readonly FakeChesscomGame[] = [
  OLD_BLITZ,
  OLD_RAPID,
  BULLET,
  UNRATED,
];

/** A newer rated blitz game, for the second press. */
export const NEWER_BLITZ = gameOf({
  id: '900000005',
  daysAgo: 2,
  timeClass: 'blitz',
  timeControl: '300',
  rated: true,
  opponent: 'MariusCC',
  side: 'white',
  result: '0-1',
  moves: '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7',
});

/** What the second press finds: the first set and one new game. */
export const SECOND_SET: readonly FakeChesscomGame[] = [
  ...FIRST_SET,
  NEWER_BLITZ,
];

/** The opponent's name in a game of the linked player. */
export const opponentOf = (game: FakeChesscomGame): string =>
  game.white === CHESSCOM_USERNAME ? game.black : game.white;
