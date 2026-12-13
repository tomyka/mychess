// The games the My games journey adds (games.spec.ts, #434): PGN text built
// here, so the persona's display name lives in one place. Each game is short
// and legal; the spec proves it with readGames from @mychess/chess.

/** Rokas Petrauskas (docs/personas/u1400.md): side Auto matches this name. */
export const PLAYER = 'Rokas Petrauskas';

/** A game of the fixture: its tags and its movetext. */
export interface FixtureGame {
  readonly event: string;
  readonly date: string;
  readonly white: string;
  readonly black: string;
  readonly result: '1-0' | '0-1' | '1/2-1/2';
  readonly moves: string;
  /** Its Site tag; Lithuania when not given. */
  readonly site?: string;
  /** Its TimeControl tag, for its speed (R-312); none when not given. */
  readonly timeControl?: string;
}

/** Rokas as White, a win, in March 2024. */
export const AS_WHITE: FixtureGame = {
  event: 'Kaunas club rapid',
  date: '2024.03.15',
  white: PLAYER,
  black: 'Jonas Kazlauskas',
  result: '1-0',
  moves:
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. d5 Bf6 10. Re1 Ne7 11. Rxe4 d6 12. Bg5 Bxg5 13. Nxg5 h6 14. Qe2 hxg5 15. Re1 Be6 16. dxe6 f6 17. Qh5+ Kf8 18. Qxh8+ 1-0',
};

/** Rokas as Black, a draw, in May 2024, at a rapid time control. */
export const AS_BLACK: FixtureGame = {
  event: 'Vilnius open',
  date: '2024.05.20',
  timeControl: '600+5',
  white: 'Egle Jankauskaite',
  black: PLAYER,
  result: '1/2-1/2',
  moves:
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 1/2-1/2',
};

/**
 * Neither player is Rokas, August 2024: Auto cannot tell his side. Its Site
 * is one Lichess game, so it was played online (#486).
 */
export const STRANGERS: FixtureGame = {
  event: 'Klaipeda masters',
  site: 'https://lichess.org/AbCd1234',
  date: '2024.08.10',
  white: 'Marius Stankus',
  black: 'Ona Butkute',
  result: '0-1',
  moves:
    '1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 d5 5. cxd5 Nxd5 6. Bg2 Nb6 7. O-O Be7 8. d3 O-O 9. a3 Be6 10. b4 f6 0-1',
};

/** A short game with a clear blunder (3... Nf6?? Qxf7#), for the analysis journey (#469). */
export const SCHOLARS_MATE: FixtureGame = {
  event: 'Kaunas club blitz',
  date: '2026.11.30',
  white: PLAYER,
  black: 'Tomas Engine',
  result: '1-0',
  moves: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
};

/**
 * One game as PGN text: the seven tag roster and its TimeControl when it has
 * one, a blank line, the moves.
 */
export function pgnOf(game: FixtureGame): string {
  const tags = [
    ['Event', game.event],
    ['Site', game.site ?? 'Lithuania'],
    ['Date', game.date],
    ['Round', '1'],
    ['White', game.white],
    ['Black', game.black],
    ['Result', game.result],
    ...(game.timeControl === undefined
      ? []
      : [['TimeControl', game.timeControl]]),
  ];
  const head = tags.map(([name, value]) => `[${name ?? ''} "${value ?? ''}"]`);
  return `${head.join('\n')}\n\n${game.moves}\n`;
}

/** The file the journey uploads: two games, Rokas as White in the first. */
export const FILE_PGN = `${pgnOf(AS_WHITE)}\n${pgnOf(AS_BLACK)}`;

/** The game pasted afterwards, whose players are strangers to Rokas. */
export const PASTED_PGN = pgnOf(STRANGERS);
