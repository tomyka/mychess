import {
  legalMoves,
  positionAfterMove,
  START_KEY,
  type Side,
} from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { gapGamesStamp, ownGameGaps } from '../src/game-gaps';
import { syncGameTraining } from '../src/game-training';
import { addImportedGames, deleteImportedGame } from '../src/imported-games';
import { useTestDatabase } from '../src/testing';
import { seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-14T12:00:00Z');

/** White: 1. Nf3 Nf6 2. d4 d5 3. c4 e6. */
const RETI = graphOf('1. Nf3 Nf6 2. d4 d5 3. c4 e6 *');

/** The key after `moves` from the start. */
function after(...moves: string[]): string {
  let key = START_KEY;
  for (const san of moves) {
    const move = legalMoves(key).find((m) => m.san === san);
    if (move === undefined) throw new Error(`not legal: ${san}`);
    key = positionAfterMove(key, move);
  }
  return key;
}

/** A game of `player`'s on `date` (`YYYY.MM.DD`, 10:00 UTC), as `side`. */
function game(
  player: string,
  n: number,
  { moves, date, side = 'white' }: { moves: string; date: string; side?: Side },
): GameToStore {
  const opponent = `Opp ${String(n)}`;
  const white = side === 'white' ? player : opponent;
  const black = side === 'white' ? opponent : player;
  const pgn = [
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[UTCDate "${date}"]`,
    '[UTCTime "10:00:00"]',
    '',
    `${moves} *`,
  ].join('\n');
  return {
    game: n,
    players: { white, black },
    value: {
      source: 'pgn',
      sourceGameId: null,
      pgn,
      white,
      black,
      result: '*',
      playedOn: date.replaceAll('.', '-'),
      event: 'Club',
      eco: null,
      opening: null,
      side,
      played: 'otb',
      timeControl: null,
    },
    fingerprint: `fp-${player}-${String(n)}`,
  };
}

const idRows = z.array(z.object({ id: z.uuid(), black: z.string() }));

/** The id of `player`'s game against `opponent`. */
async function gameId(player: string, opponent: string): Promise<string> {
  const rows = idRows.parse(
    (
      await client.query(
        'select id, black from imported_games where player_account_id = $1',
        [player],
      )
    ).rows,
  );
  const found = rows.find((row) => row.black === opponent);
  if (found === undefined) throw new Error(`no game against ${opponent}`);
  return found.id;
}

describe('ownGameGaps (R-323)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Reti',
      graph: RETI,
      now: NOW,
    });
  });

  it('ranks the gaps of the player own games and never reads another player games', async () => {
    await addImportedGames(
      db,
      'p',
      [
        game('P', 1, { moves: '1. Nf3 d5 2. d4', date: '2026.12.10' }),
        game('P', 2, { moves: '1. Nf3 d5 2. g3', date: '2026.12.12' }),
        game('P', 3, { moves: '1. Nf3 Nf6 2. d4 g6', date: '2026.12.11' }),
      ],
      NOW,
    );
    await addImportedGames(
      db,
      'q',
      [
        game('Q', 1, { moves: '1. Nf3 c5 2. e4', date: '2026.12.13' }),
        game('Q', 2, { moves: '1. Nf3 c5 2. e4', date: '2026.12.13' }),
        game('Q', 3, { moves: '1. Nf3 c5 2. e4', date: '2026.12.13' }),
      ],
      NOW,
    );
    await syncGameTraining(db, 'p', NOW);
    await syncGameTraining(db, 'q', NOW);
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([
      {
        fromKey: after('Nf3'),
        san: 'd5',
        games: 2,
        lastPlayedAt: new Date('2026-12-12T10:00:00Z'),
        lastGameId: await gameId('p', 'Opp 2'),
      },
      {
        fromKey: after('Nf3', 'Nf6', 'd4'),
        san: 'g6',
        games: 1,
        lastPlayedAt: new Date('2026-12-11T10:00:00Z'),
        lastGameId: await gameId('p', 'Opp 3'),
      },
    ]);
    expect(await ownGameGaps(db, 'q', RETI, NOW)).toEqual([
      expect.objectContaining({ san: 'c5', games: 3 }),
    ]);
  });

  it('reads only games of the repertoire side, of the last twelve months, already traced', async () => {
    await addImportedGames(
      db,
      'p',
      [
        game('P', 1, { moves: '1. Nf3 d5', date: '2025.11.01' }),
        game('P', 2, {
          moves: '1. e4 Nf6 2. Nf3 d5',
          date: '2026.12.10',
          side: 'black',
        }),
      ],
      NOW,
    );
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([]);
    await syncGameTraining(db, 'p', NOW);
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([]);
    await addImportedGames(
      db,
      'p',
      [game('P', 3, { moves: '1. Nf3 d5', date: '2026.12.10' })],
      NOW,
    );
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([]);
    await syncGameTraining(db, 'p', NOW);
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([
      expect.objectContaining({ fromKey: after('Nf3'), san: 'd5', games: 1 }),
    ]);
  });

  it('reads nothing of a game from its Player mistake on (R-318)', async () => {
    // 1. d4 where the repertoire plays 1. Nf3 is the mistake; the game then
    // transposes into the repertoire, where 3... c6 would be a gap.
    const moves = '1. d4 Nf6 2. Nf3 d5 3. c4 c6';
    await addImportedGames(
      db,
      'p',
      [game('P', 1, { moves, date: '2026.12.10' })],
      NOW,
    );
    await syncGameTraining(db, 'p', NOW);
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([]);
    const current = await client.query(
      'select played_san from game_deviations where current',
    );
    expect(current.rows).toEqual([{ played_san: 'd4' }]);
    // A mistake that no longer counts (a later repertoire change) leaves the game whole.
    await client.query('update game_deviations set current = false');
    expect(await ownGameGaps(db, 'p', RETI, NOW)).toEqual([
      expect.objectContaining({
        fromKey: after('Nf3', 'Nf6', 'd4', 'd5', 'c4'),
        san: 'c6',
        games: 1,
      }),
    ]);
  });
});

describe('gapGamesStamp (#521)', () => {
  const LATER = new Date('2026-12-14T13:00:00Z');
  const stamp = (player = 'p', now = NOW) =>
    gapGamesStamp(db, player, 'white', now);

  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Reti',
      graph: RETI,
      now: NOW,
    });
    await addImportedGames(
      db,
      'p',
      [game('P', 1, { moves: '1. d4 Nf6 2. Nf3 d5', date: '2026.12.10' })],
      NOW,
    );
    await syncGameTraining(db, 'p', NOW);
  });

  it('stays the same while nothing the gaps read changes', async () => {
    expect(await stamp()).toBe(await stamp());
    expect(await stamp('p', LATER)).toBe(await stamp());
  });

  it('changes when a traced game is added', async () => {
    const before = await stamp();
    await addImportedGames(
      db,
      'p',
      [game('P', 2, { moves: '1. Nf3 d5', date: '2026.12.11' })],
      LATER,
    );
    // Not traced yet: the gaps do not read it.
    expect(await stamp()).toBe(before);
    await syncGameTraining(db, 'p', LATER);
    expect(await stamp()).not.toBe(before);
  });

  it('changes when a traced game is removed', async () => {
    const before = await stamp();
    expect(await deleteImportedGame(db, 'p', await gameId('p', 'Opp 1'))).toBe(
      true,
    );
    expect(await stamp()).not.toBe(before);
  });

  it('changes when a game is traced again, as after a side change', async () => {
    const id = await gameId('p', 'Opp 1');
    const before = await stamp();
    await client.query(
      'update imported_games set traced_at = $2 where id = $1',
      [id, LATER],
    );
    expect(await stamp()).not.toBe(before);
  });

  it('changes when the game mistake moves, even with as many current mistakes', async () => {
    const id = await gameId('p', 'Opp 1');
    // A later repertoire change only marks the rows (deviationChange): the
    // count of current rows and every timestamp stay as they were.
    await client.query(
      `insert into game_deviations (game_id, move_key, played_san, lapsed, current, created_at)
       values ($1, 'another-move', 'd4', false, false, $2)`,
      [id, NOW],
    );
    const before = await stamp();
    await client.query(
      'update game_deviations set current = not current where game_id = $1',
      [id],
    );
    expect(await stamp()).not.toBe(before);
    await client.query('update game_deviations set current = false');
    const none = await stamp();
    expect(none).not.toBe(before);
    await client.query('update game_deviations set current = true');
    expect(await stamp()).not.toBe(none);
  });

  it('is unchanged by another player games and by games of the other side', async () => {
    const before = await stamp();
    await addImportedGames(
      db,
      'q',
      [game('Q', 1, { moves: '1. Nf3 c5', date: '2026.12.12' })],
      LATER,
    );
    await syncGameTraining(db, 'q', LATER);
    await addImportedGames(
      db,
      'p',
      [
        game('P', 3, {
          moves: '1. e4 Nf6 2. Nf3 d5',
          date: '2026.12.12',
          side: 'black',
        }),
      ],
      LATER,
    );
    await syncGameTraining(db, 'p', LATER);
    expect(await stamp()).toBe(before);
    expect(await stamp('q')).not.toBe(await stamp('nobody'));
  });

  it('drops a game once it is older than twelve months', async () => {
    const before = await stamp();
    expect(await stamp('p', new Date('2027-12-11T12:00:00Z'))).not.toBe(before);
  });
});
