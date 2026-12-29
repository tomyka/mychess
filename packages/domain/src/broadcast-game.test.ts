import { gameFamily } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  BROADCAST_GAME_ISSUE,
  BROADCAST_RESULTS,
  BROADCAST_TEXT_MAX,
  FIDE_SEARCH_LIFETIME_MS,
  FOUND_GAMES_LIMIT,
  LICHESS_GAME_URL,
  broadcastGameSchema,
  broadcastGameSpeed,
  capFoundGames,
  fideSearchExpired,
  fideSearchExpiresAt,
  gameForPlayer,
  groupByColourAndFamily,
  isIndexableGame,
  preferOfficialCopies,
  type BroadcastGameInput,
  type OfficialCopyGame,
  type BroadcastPairing,
  type PreparationGame,
} from './broadcast-game';
import { fideIdSchema, type FideId } from './fide-id';

const id = (n: number): FideId => fideIdSchema.parse(n);
const maybeId = (n: number | null): FideId | null =>
  n === null ? null : id(n);

const game = (overrides: Partial<BroadcastPairing> = {}): BroadcastPairing => ({
  white: 'Player, White',
  whiteFideId: id(100),
  black: 'Player, Black',
  blackFideId: id(200),
  result: '1-0',
  ...overrides,
});

describe('gameForPlayer (#316, R-185)', () => {
  it('gives the white player the black opponent', () => {
    expect(gameForPlayer(game(), id(100))).toEqual({
      colour: 'white',
      opponent: { name: 'Player, Black', fideId: 200 },
      outcome: 'win',
    });
  });

  it('gives the black player the white opponent', () => {
    expect(gameForPlayer(game(), id(200))).toEqual({
      colour: 'black',
      opponent: { name: 'Player, White', fideId: 100 },
      outcome: 'loss',
    });
  });

  it('keeps an opponent without a FIDE ID', () => {
    expect(
      gameForPlayer(game({ blackFideId: null }), id(100)).opponent,
    ).toEqual({ name: 'Player, Black', fideId: null });
  });

  it.each([
    ['1-0', 100, 'win'],
    ['1-0', 200, 'loss'],
    ['0-1', 100, 'loss'],
    ['0-1', 200, 'win'],
    ['1/2-1/2', 100, 'draw'],
    ['1/2-1/2', 200, 'draw'],
    ['*', 100, 'unknown'],
    ['*', 200, 'unknown'],
  ] as const)('reads %s for player %d as a %s', (result, player, outcome) => {
    expect(gameForPlayer(game({ result }), id(player)).outcome).toBe(outcome);
  });

  it('throws for a game the player is not in: the search never returns one', () => {
    expect(() => gameForPlayer(game(), id(300))).toThrow(RangeError);
  });

  it('throws for a game with the player on both sides: the index never holds one', () => {
    expect(() =>
      gameForPlayer(
        game({ whiteFideId: id(100), blackFideId: id(100) }),
        id(100),
      ),
    ).toThrow(RangeError);
  });
});

describe('isIndexableGame (#316, spec decision 1)', () => {
  it.each([
    [100, 200, true],
    [100, null, true],
    [null, 200, true],
    [null, null, false],
    [100, 100, false],
  ] as const)(
    'white %s, black %s, is indexed: %s',
    (white, black, indexable) => {
      expect(
        isIndexableGame(
          game({ whiteFideId: maybeId(white), blackFideId: maybeId(black) }),
        ),
      ).toBe(indexable);
    },
  );
});

describe('BROADCAST_RESULTS', () => {
  it('lists the four PGN results', () => {
    expect(BROADCAST_RESULTS).toEqual(['1-0', '0-1', '1/2-1/2', '*']);
  });
});

describe('LICHESS_GAME_URL (#316, security M1)', () => {
  const pattern = new RegExp(LICHESS_GAME_URL);

  it('holds no quote, so a check constraint can inline it', () => {
    expect(LICHESS_GAME_URL).not.toContain("'");
  });

  it.each([
    'https://lichess.org/broadcast/synthetic-open/round-1/AbCd1234',
    'https://lichess.org/AbCd1234',
    'https://lichess.org/broadcast/a_b/c-d/0',
  ])('accepts %j', (url) => {
    expect(pattern.test(url)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'http://lichess.org/AbCd1234',
    'https://lichess.org.example.com/AbCd1234',
    'https://example.com/lichess.org/AbCd1234',
    'https://lichessXorg/AbCd1234',
    'https://lichess.org/',
    'https://lichess.org/a?b=c',
    'https://lichess.org/a#b',
    'https://lichess.org/a b',
    'https://lichess.org/a"b',
    "https://lichess.org/a'b",
    'https://lichess.org/a<b',
    'https://lichess.org/a\nb',
    ' https://lichess.org/a',
  ])('refuses %j', (url) => {
    expect(pattern.test(url)).toBe(false);
  });
});

describe('broadcastGameSpeed (R-313)', () => {
  it('reads the time control by R-312', () => {
    expect(broadcastGameSpeed('5400+30')).toBe('classical');
    expect(broadcastGameSpeed('900+10')).toBe('rapid');
    expect(broadcastGameSpeed('180+2')).toBe('blitz');
    expect(broadcastGameSpeed('60+0')).toBe('bullet');
  });

  it('is classical without a usable time control: broadcast games are over the board', () => {
    expect(broadcastGameSpeed(null)).toBe('classical');
    expect(broadcastGameSpeed('?')).toBe('classical');
  });
});

describe('broadcastGameSchema (#316, security M3)', () => {
  const record = (
    overrides: Partial<BroadcastGameInput> = {},
  ): BroadcastGameInput => ({
    url: 'https://lichess.org/broadcast/synthetic-open/round-1/AbCd1234',
    white: 'Player, White',
    whiteFideId: 100,
    black: 'Player, Black',
    blackFideId: 200,
    date: '2025-01-05',
    result: '1-0',
    eco: 'B90',
    opening: 'Sicilian Defense',
    event: 'Synthetic Open',
    timeControl: '5400+30',
    ...overrides,
  });

  it('keeps a valid game', () => {
    expect(broadcastGameSchema.parse(record())).toEqual(record());
  });

  it('keeps a game without date, ECO, opening, time control or one FIDE ID', () => {
    const sparse = record({
      date: null,
      eco: null,
      opening: null,
      timeControl: null,
      blackFideId: null,
    });
    expect(broadcastGameSchema.parse(sparse)).toEqual(sparse);
  });

  it('trims the names, the event and the opening', () => {
    expect(
      broadcastGameSchema.parse(
        record({ white: ' W ', black: ' B ', event: ' E ', opening: ' O ' }),
      ),
    ).toMatchObject({ white: 'W', black: 'B', event: 'E', opening: 'O' });
  });

  it('keeps a text of the most characters allowed', () => {
    expect(BROADCAST_TEXT_MAX).toBe(200);
    const name = 'x'.repeat(BROADCAST_TEXT_MAX);
    expect(broadcastGameSchema.parse(record({ white: name })).white).toBe(name);
  });

  it.each<[string, Readonly<Record<string, unknown>>]>([
    ['a javascript: URL', { url: 'javascript:alert(1)' }],
    ['another host', { url: 'https://example.com/AbCd1234' }],
    ['a FIDE ID of 0', { whiteFideId: 0 }],
    ['a negative FIDE ID', { blackFideId: -5 }],
    ['a FIDE ID of ten digits', { whiteFideId: 1_000_000_000 }],
    ['a fractional FIDE ID', { whiteFideId: 1.5 }],
    ['no FIDE ID', { whiteFideId: null, blackFideId: null }],
    ['the same FIDE ID on both sides', { blackFideId: 100 }],
    ['a date that does not exist', { date: '2025-02-30' }],
    ['a date in another form', { date: '2025.01.05' }],
    ['a partial date', { date: '2025-1-5' }],
    ['a result that does not exist', { result: '2-0' }],
    ['a blank name', { white: '   ' }],
    ['a name over the limit', { black: 'x'.repeat(BROADCAST_TEXT_MAX + 1) }],
    ['a control character in a name', { white: 'A\u0000B' }],
    ['a line break in the event', { event: 'A\nB' }],
    ['a control character in the opening', { opening: 'A\u007fB' }],
    ['a control character in the ECO', { eco: 'B9\u00070' }],
    // #346: bidi controls and zero-width characters can spoof a name.
    ['a bidi override in a name', { white: 'A‮B' }],
    ['a bidi isolate in the event', { event: 'A⁦B' }],
    ['a zero-width space in the opening', { opening: 'A​B' }],
    // R-313: a time control as timeControlOf (packages/chess) keeps it.
    ['a time control with a letter', { timeControl: '90 min' }],
    ['a blank time control', { timeControl: '' }],
    ['a time control over 64 characters', { timeControl: '1'.repeat(65) }],
    ['no time control field', { timeControl: undefined }],
  ])('refuses %s', (_, overrides) => {
    const parsed = broadcastGameSchema.safeParse({ ...record(), ...overrides });
    expect(parsed.success).toBe(false);
    const messages = parsed.error?.issues.map((issue) => issue.message) ?? [];
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      // Message-catalogue keys only (CLAUDE.md); a FIDE ID keeps its own.
      expect([BROADCAST_GAME_ISSUE, 'fide.idInvalid']).toContain(message);
    }
  });
});

describe('groupByColourAndFamily (#348, R-189, R-190, R-328)', () => {
  interface Game extends PreparationGame {
    readonly name: string;
  }
  interface Played extends Omit<PreparationGame, 'family'> {
    readonly eco: string | null;
  }
  /** A game whose family the server decided by `gameFamily`. */
  const played = (name: string, over: Partial<Played> = {}): Game => {
    const game: Played = {
      colour: 'white',
      outcome: 'win',
      eco: null,
      opening: 'Sicilian Defense: Najdorf Variation',
      date: '2026-10-01',
      ...over,
    };
    return { name, ...game, family: gameFamily(game.eco, game.opening) };
  };
  const names = (games: readonly Game[]): string[] =>
    games.map((game) => game.name);

  it('gives no section for no games', () => {
    expect(groupByColourAndFamily([])).toEqual([]);
  });

  it('puts the games as White first, then as Black, whatever the order given', () => {
    const sections = groupByColourAndFamily([
      played('b', { colour: 'black' }),
      played('w'),
    ]);
    expect(sections.map((section) => section.colour)).toEqual([
      'white',
      'black',
    ]);
    expect(
      sections.map((section) => names(section.groups[0]?.games ?? [])),
    ).toEqual([['w'], ['b']]);
  });

  it('leaves out a colour with no games', () => {
    const sections = groupByColourAndFamily([played('b', { colour: 'black' })]);
    expect(sections.map((section) => section.colour)).toEqual(['black']);
  });

  it('groups by family, the variations of one family together', () => {
    const [white] = groupByColourAndFamily([
      played('najdorf'),
      played('dragon', { opening: 'Sicilian Defense: Dragon Variation' }),
      played('russian', { opening: 'Russian Game' }),
    ]);
    expect(
      white?.groups.map((group) => [group.family, names(group.games)]),
    ).toEqual([
      ['Sicilian Defense', ['najdorf', 'dragon']],
      ['Russian Game', ['russian']],
    ]);
  });

  it('orders the groups by game count, most first, ties by family name', () => {
    const [white] = groupByColourAndFamily([
      played('r1', { opening: 'Russian Game' }),
      played('s1', { opening: 'Scotch Game' }),
      played('s2', { opening: 'Scotch Game: Classical' }),
      played('e1', { opening: 'English Opening' }),
      played('c1', { opening: 'Caro-Kann Defense' }),
    ]);
    expect(white?.groups.map((group) => group.family)).toEqual([
      'Scotch Game',
      'Caro-Kann Defense',
      'English Opening',
      'Russian Game',
    ]);
  });

  it('puts the games with no opening in one group, last even when it is the largest', () => {
    const [white] = groupByColourAndFamily([
      played('u1', { opening: null }),
      played('u2', { opening: '' }),
      played('u3', { opening: ': Najdorf' }),
      played('s1'),
    ]);
    expect(
      white?.groups.map((group) => [group.family, names(group.games)]),
    ).toEqual([
      ['Sicilian Defense', ['s1']],
      [null, ['u1', 'u2', 'u3']],
    ]);
  });

  it('keeps the unknown group last when it comes first', () => {
    const [white] = groupByColourAndFamily([
      played('s1'),
      played('u1', { opening: null }),
      played('r1', { opening: 'Russian Game' }),
    ]);
    expect(white?.groups.map((group) => group.family)).toEqual([
      'Russian Game',
      'Sicilian Defense',
      null,
    ]);
  });

  it('lists a group newest first, an undated game last, equal dates in the order given', () => {
    const [white] = groupByColourAndFamily([
      played('old', { date: '2026-01-05' }),
      played('undated-1', { date: null }),
      played('new', { date: '2026-10-20' }),
      played('same-a', { date: '2026-05-01' }),
      played('undated-2', { date: null }),
      played('same-b', { date: '2026-05-01' }),
    ]);
    expect(names(white?.groups[0]?.games ?? [])).toEqual([
      'new',
      'same-a',
      'same-b',
      'old',
      'undated-1',
      'undated-2',
    ]);
  });

  it('scores each group from the player’s side, unfinished games apart', () => {
    const sections = groupByColourAndFamily([
      played('w1'),
      played('w2'),
      played('d1', { outcome: 'draw' }),
      played('l1', { outcome: 'loss' }),
      played('u1', { outcome: 'unknown' }),
      played('r1', { opening: 'Russian Game', outcome: 'loss' }),
      played('b1', { colour: 'black', outcome: 'draw' }),
    ]);
    expect(
      sections.map((section) =>
        section.groups.map((group) => [group.family, group.score]),
      ),
    ).toEqual([
      [
        ['Sicilian Defense', { win: 2, draw: 1, loss: 1, unknown: 1 }],
        ['Russian Game', { win: 0, draw: 0, loss: 1, unknown: 0 }],
      ],
      [['Sicilian Defense', { win: 0, draw: 1, loss: 0, unknown: 0 }]],
    ]);
  });

  it('keeps every game it was given, once', () => {
    const games = [
      played('a'),
      played('b', { colour: 'black', opening: null }),
      played('c', { opening: 'Russian Game', date: null }),
      played('d', { colour: 'black' }),
    ];
    const kept = groupByColourAndFamily(games).flatMap((section) =>
      section.groups.flatMap((group) => names(group.games)),
    );
    expect(kept.toSorted()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts a nameless game with an ECO code under that code’s family, as prep does', () => {
    const [white] = groupByColourAndFamily([
      played('named'),
      played('code-only', { eco: 'B90', opening: null }),
      played('neither', { opening: null }),
    ]);
    expect(
      white?.groups.map((group) => [group.family, names(group.games)]),
    ).toEqual([
      ['Sicilian Defense', ['named', 'code-only']],
      [null, ['neither']],
    ]);
  });

  it('gives each family its share of the colour’s games', () => {
    const sections = groupByColourAndFamily([
      played('s1'),
      played('s2'),
      played('s3'),
      played('r1', { opening: 'Russian Game' }),
      played('b1', { colour: 'black' }),
    ]);
    expect(
      sections.map((section) =>
        section.groups.map((group) => [group.family, group.share]),
      ),
    ).toEqual([
      [
        ['Sicilian Defense', 0.75],
        ['Russian Game', 0.25],
      ],
      [['Sicilian Defense', 1]],
    ]);
  });

  it('splits a family by the head of its variation, most first, with each one’s share and score', () => {
    const [white] = groupByColourAndFamily([
      played('closed-1', { opening: 'Ruy Lopez: Closed, Chigorin Defense' }),
      played('berlin', {
        opening: 'Ruy Lopez: Berlin Defense',
        outcome: 'draw',
      }),
      played('closed-2', { opening: 'Ruy Lopez: Closed', outcome: 'loss' }),
      played('closed-3', { opening: 'Ruy Lopez: Closed, Breyer Defense' }),
    ]);
    expect(
      white?.groups[0]?.variations.map((group) => [
        group.variation,
        names(group.games),
        group.share,
        group.score,
      ]),
    ).toEqual([
      [
        'Closed',
        ['closed-1', 'closed-2', 'closed-3'],
        0.75,
        { win: 2, draw: 0, loss: 1, unknown: 0 },
      ],
      [
        'Berlin Defense',
        ['berlin'],
        0.25,
        { win: 0, draw: 1, loss: 0, unknown: 0 },
      ],
    ]);
  });

  it('lets the unnamed variation lead when it has the most games, and puts it last on a tie', () => {
    const [white] = groupByColourAndFamily([
      played('plain-1', { opening: 'Sicilian Defense' }),
      played('plain-2', { opening: 'Sicilian Defense' }),
      played('alapin', { opening: 'Sicilian Defense: Alapin Variation' }),
      played('kan', { opening: 'Sicilian Defense: Kan Variation' }),
      played('najdorf'),
      played('najdorf-2'),
    ]);
    expect(
      white?.groups[0]?.variations.map((group) => group.variation),
    ).toEqual(['Najdorf Variation', null, 'Alapin Variation', 'Kan Variation']);
    const [led] = groupByColourAndFamily([
      played('plain-1', { opening: 'Sicilian Defense' }),
      played('plain-2', { opening: 'Sicilian Defense' }),
      played('najdorf'),
    ]);
    expect(led?.groups[0]?.variations.map((group) => group.variation)).toEqual([
      null,
      'Najdorf Variation',
    ]);
  });

  it('lists a variation’s games newest first', () => {
    const [white] = groupByColourAndFamily([
      played('old', { date: '2026-01-05' }),
      played('undated', { date: null }),
      played('new', { date: '2026-10-20' }),
    ]);
    expect(names(white?.groups[0]?.variations[0]?.games ?? [])).toEqual([
      'new',
      'old',
      'undated',
    ]);
  });
});

describe('preferOfficialCopies (#349, spec decision 5)', () => {
  /** A found game of the searched player; official unless said otherwise. */
  const found = (
    url: string,
    over: Partial<OfficialCopyGame> = {},
  ): OfficialCopyGame & { readonly url: string } => ({
    url,
    official: true,
    date: '2026-03-01',
    colour: 'white',
    opponent: { name: 'Synthetic Opponent', fideId: id(200) },
    outcome: 'win',
    ...over,
  });
  const urls = (games: readonly { readonly url: string }[]): string[] =>
    games.map((game) => game.url);

  it('drops the community copy of a game an official copy holds, keeping the order', () => {
    const games = [
      found('community', { official: false }),
      found('other', { date: '2026-02-01' }),
      found('official'),
    ];
    expect(urls(preferOfficialCopies(games))).toEqual(['other', 'official']);
  });

  it.each([
    ['date', { date: '2026-03-02' }],
    ['colour', { colour: 'black' }],
    ['opponent', { opponent: { name: 'Synthetic Opponent', fideId: id(201) } }],
    ['result', { outcome: 'draw' }],
  ] as const)('keeps a community game with another %s', (_, over) => {
    const games = [
      found('community', { official: false, ...over }),
      found('o'),
    ];
    expect(urls(preferOfficialCopies(games))).toEqual(['community', 'o']);
  });

  it('keeps an undated community game, which no date can match', () => {
    const games = [
      found('community', { official: false, date: null }),
      found('o', { date: null }),
    ];
    expect(urls(preferOfficialCopies(games))).toHaveLength(2);
  });

  it('keeps a community game against an opponent without a FIDE ID', () => {
    const unknown = { name: 'Synthetic Opponent', fideId: null };
    const games = [
      found('community', { official: false, opponent: unknown }),
      found('o', { opponent: unknown }),
    ];
    expect(urls(preferOfficialCopies(games))).toHaveLength(2);
  });

  it('keeps every official game and every community game no official one matches', () => {
    const games = [
      found('o1'),
      found('o2'),
      found('c1', { official: false }),
      found('c2', { official: false, date: '2026-01-01' }),
      found('c3', { official: false, date: '2026-01-01' }),
    ];
    expect(urls(preferOfficialCopies(games))).toEqual(['o1', 'o2', 'c2', 'c3']);
  });

  it('matches an unfinished result to an unfinished result only', () => {
    const games = [
      found('community', { official: false, outcome: 'unknown' }),
      found('o', { outcome: 'unknown' }),
    ];
    expect(urls(preferOfficialCopies(games))).toEqual(['o']);
  });
});

describe('capFoundGames (#316, security L1)', () => {
  const numbered = (n: number): number[] =>
    Array.from({ length: n }, (_, i) => i);

  it('gives at most 1,000 games a search', () => {
    expect(FOUND_GAMES_LIMIT).toBe(1000);
  });

  it('gives every game up to the limit, not truncated', () => {
    expect(capFoundGames([])).toEqual({ games: [], truncated: false });
    const full = numbered(FOUND_GAMES_LIMIT);
    expect(capFoundGames(full)).toEqual({ games: full, truncated: false });
  });

  it('gives the first games up to the limit, truncated, when there are more', () => {
    const found = capFoundGames(numbered(FOUND_GAMES_LIMIT + 1));
    expect(found.games).toEqual(numbered(FOUND_GAMES_LIMIT));
    expect(found.truncated).toBe(true);
  });
});

describe('the FIDE ID search lifetime (#316, security task 4)', () => {
  const STARTED = new Date('2026-11-10T10:00:00Z');
  const at = (ms: number) => new Date(STARTED.getTime() + ms);

  it('lasts an hour from the start', () => {
    expect(FIDE_SEARCH_LIFETIME_MS).toBe(60 * 60_000);
    expect(fideSearchExpiresAt(STARTED)).toBe(STARTED.getTime() + 60 * 60_000);
  });

  it('holds until the hour ends and has expired at its end', () => {
    const expiresAt = fideSearchExpiresAt(STARTED);
    expect(fideSearchExpired(expiresAt, at(FIDE_SEARCH_LIFETIME_MS - 1))).toBe(
      false,
    );
    expect(fideSearchExpired(expiresAt, at(FIDE_SEARCH_LIFETIME_MS))).toBe(
      true,
    );
    expect(fideSearchExpired(expiresAt, at(FIDE_SEARCH_LIFETIME_MS + 1))).toBe(
      true,
    );
  });
});
