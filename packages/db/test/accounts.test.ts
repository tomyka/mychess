import { randomUUID } from 'node:crypto';
import {
  fenOf,
  grade,
  moveKey,
  START_KEY,
  startReview,
  type RepertoireGraph,
} from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { describe, expect, it } from 'vitest';
import {
  acceptInvite,
  completeOnboarding,
  createInvite,
  setPersonalNote,
  upsertCoachNote,
  exportAccount,
  findAccountByEmail,
  findAccountById,
  revokeInvite,
  updateProfile,
} from '../src';
import type { AccountExport, ExportedGame } from '../src/account-export';
import { saveAnalysis } from '../src/game-analyses';
import { exportedGameRows } from '../src/game-export';
import { addImportedGames, listImportedGames } from '../src/imported-games';
import { inviteTokenHash } from '../src/invite-token';
import { providerAccounts, sessions } from '../src/schema';
import {
  deleteAccount,
  shareRepertoire,
  useTestDatabase,
} from '../src/testing';
import { reviewResults } from '../src/training-schema';
import { seedAccount, seedVerification } from './support/accounts';
import { seedCoach, seedGroup, seedPlayer } from './support/coaching';
import {
  graphOf,
  LONDON,
  T0 as RT0,
  newRepertoire,
} from './support/repertoires';
import { writeReview } from './support/training';

const { db, client } = useTestDatabase();
const T0 = new Date('2026-10-16T08:00:00Z');
const NOW = new Date('2026-10-16T09:00:00Z');

const storedGame = (n: number): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '1-0',
    playedOn: `2024-01-${String(n).padStart(2, '0')}`,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played: 'otb',
    timeControl: null,
  },
  fingerprint: `fp-${String(n)}`,
});

const counts = async (): Promise<unknown> =>
  (
    await client.query(`select
      (select count(*) from accounts)::int as accounts,
      (select count(*) from sessions)::int as sessions,
      (select count(*) from provider_accounts)::int as providers,
      (select count(*) from verifications)::int as verifications`)
  ).rows[0];

const verificationIds = async (): Promise<unknown> =>
  (await client.query('select id from verifications order by id')).rows.map(
    (row: { id: string }) => row.id,
  );

const accountRows = async (): Promise<unknown> =>
  (
    await client.query(
      'select id, display_name, onboarded_at, updated_at from accounts order by id',
    )
  ).rows;

describe('findAccountById / findAccountByEmail', () => {
  it('returns the parsed account', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    const account = await findAccountById(db, 'a1');
    expect(account).toEqual({
      id: 'a1',
      email: 'ruta@example.lt',
      emailVerified: true,
      displayName: 'a1',
      entitlement: 'free',
      admin: false,
      disabledAt: null,
      onboardedAt: null,
      coachSince: null,
      createdAt: T0,
    });
    expect(await findAccountByEmail(db, 'ruta@example.lt')).toEqual(account);
    expect(await findAccountByEmail(db, 'jonas@example.lt')).toMatchObject({
      id: 'a2',
    });
  });

  it('says whether the email was proven (R-87)', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await client.query('update accounts set email_verified = false');
    expect(await findAccountById(db, 'a1')).toMatchObject({
      emailVerified: false,
    });
  });

  it("exports the requester's repertoires oldest first, whatever order they were stored in", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    const later = new Date('2026-10-17T09:00:00Z');
    const stored = async (name: string, now: Date) =>
      newRepertoire(db, {
        ownerId: 'a1',
        side: 'white',
        name,
        graph: graphOf('1. d4 *'),
        now,
      });
    await stored('Antrasis', later);
    await stored('Pirmasis', RT0);
    const data = await exportAccount(db, 'a1', NOW);
    expect(data?.repertoires.map((r) => [r.name, r.createdAt])).toEqual([
      ['Pirmasis', '2026-10-17T08:00:00.000Z'],
      ['Antrasis', '2026-10-17T09:00:00.000Z'],
    ]);
  });

  it('returns undefined for an unknown account', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    expect(await findAccountById(db, 'nobody')).toBeUndefined();
    expect(await findAccountByEmail(db, 'nobody@example.lt')).toBeUndefined();
  });
});

describe('completeOnboarding and updateProfile', () => {
  it('sets the name, the language and the onboarding time of that account only', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await completeOnboarding(db, 'a1', { displayName: 'Rūta' }, NOW);
    expect(await accountRows()).toEqual([
      {
        id: 'a1',
        display_name: 'Rūta',
        onboarded_at: NOW,
        updated_at: NOW,
      },
      {
        id: 'a2',
        display_name: 'a2',
        onboarded_at: null,
        updated_at: T0,
      },
    ]);
  });

  it('changes the name of that account only, without touching onboarding', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await updateProfile(db, 'a1', { displayName: 'Rūta K.' }, NOW);
    expect(await accountRows()).toEqual([
      {
        id: 'a1',
        display_name: 'Rūta K.',
        onboarded_at: null,
        updated_at: NOW,
      },
      {
        id: 'a2',
        display_name: 'a2',
        onboarded_at: null,
        updated_at: T0,
      },
    ]);
  });
});

describe('deleteAccount', () => {
  it('removes the account, its sessions, links and magic-link tokens, and nobody else', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await deleteAccount(db, 'a1');
    expect(await counts()).toEqual({
      accounts: 1,
      sessions: 1,
      providers: 1,
      verifications: 1,
    });
    expect(await findAccountById(db, 'a1')).toBeUndefined();
    expect(await findAccountById(db, 'a2')).toBeDefined();
    expect(await verificationIds()).toEqual(['v-a2']);
  });

  it('removes every token for the email and keeps rows that are not JSON objects or name another email', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedVerification(
      db,
      'v-second',
      ' {"email":"ruta@example.lt","name":""}',
    );
    await seedVerification(db, 'v-plain', 'ruta@example.lt');
    await seedVerification(db, 'v-broken', '{ruta@example.lt');
    await seedVerification(db, 'v-scalar', '"ruta@example.lt"');
    await seedVerification(db, 'v-array', '["ruta@example.lt"]');
    await seedVerification(db, 'v-no-email', '{"state":"ruta@example.lt"}');
    await seedVerification(db, 'v-other', '{"email":"jonas@example.lt"}');
    await deleteAccount(db, 'a1');
    expect(await verificationIds()).toEqual([
      'v-array',
      'v-broken',
      'v-no-email',
      'v-other',
      'v-plain',
      'v-scalar',
    ]);
  });

  it('removes a token whose email differs only in case and outer spaces', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedVerification(db, 'v-mixed', '{"email":"  Ruta@Example.LT "}');
    await seedVerification(db, 'v-other', '{"email":" Jonas@Example.lt"}');
    await deleteAccount(db, 'a1');
    expect(await verificationIds()).toEqual(['v-other']);
  });

  it("removes the account's stored games and keeps another player's", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await addImportedGames(db, 'a1', [storedGame(1)], NOW);
    await addImportedGames(db, 'a2', [storedGame(2)], NOW);
    await deleteAccount(db, 'a1');
    expect(
      (
        await client.query(
          'select player_account_id from imported_games order by id',
        )
      ).rows,
    ).toEqual([{ player_account_id: 'a2' }]);
  });

  it('does nothing for an unknown account', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await deleteAccount(db, 'nobody');
    expect(await counts()).toEqual({
      accounts: 1,
      sessions: 1,
      providers: 1,
      verifications: 1,
    });
  });
});

/** The export with its streamed games read into an array (#474). */
async function settled(
  data: AccountExport | undefined,
): Promise<
  (Omit<AccountExport, 'games'> & { games: ExportedGame[] }) | undefined
> {
  if (data === undefined) return undefined;
  const games: ExportedGame[] = [];
  for await (const game of data.games) games.push(game);
  return { ...data, games };
}

describe('exportAccount', () => {
  it('holds the profile and linked providers of the requester only, never tokens', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await db.insert(providerAccounts).values({
      id: 'p-a1-google',
      providerAccountId: 'google-a1',
      providerId: 'google',
      ownerAccountId: 'a1',
      accessToken: 'encrypted',
      createdAt: NOW,
      updatedAt: NOW,
    });
    const data = await settled(await exportAccount(db, 'a1', NOW));
    expect(data).toEqual({
      account: {
        email: 'ruta@example.lt',
        displayName: 'a1',
        image: null,
        entitlement: 'free',
        onboardedAt: null,
        coachSince: null,
        createdAt: '2026-10-16T08:00:00.000Z',
      },
      linkedProviders: [
        {
          provider: 'lichess',
          username: null,
          linkedAt: '2026-10-16T08:00:00.000Z',
        },
        {
          provider: 'google',
          username: null,
          linkedAt: '2026-10-16T09:00:00.000Z',
        },
      ],
      sessions: [
        {
          ipAddress: null,
          userAgent: null,
          createdAt: '2026-10-16T08:00:00.000Z',
          expiresAt: '2027-01-14T08:00:00.000Z',
        },
      ],
      coaching: {
        coaches: [],
        groups: [],
        invites: [],
        shares: [],
        coachNotes: [],
        assignments: [],
        forkOffers: [],
      },
      repertoires: [],
      personalNotes: [],
      games: [],
      gameSync: [],
      forkCoachNotes: [],
      training: { reviews: [], results: [], variations: [] },
    });
    expect(JSON.stringify(data)).not.toMatch(/encrypted|jonas|t-a1/);
  });

  it("holds the requester's own games only, oldest first, never an id or a hash (#434)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await addImportedGames(db, 'a1', [storedGame(1)], NOW);
    await addImportedGames(db, 'a2', [storedGame(2)], NOW);
    const data = await settled(await exportAccount(db, 'a1', NOW));
    expect(data?.games).toEqual([
      {
        source: 'pgn',
        white: 'Rokas',
        black: 'Opp 1',
        result: '1-0',
        playedOn: '2024-01-01',
        event: 'Club',
        opening: null,
        side: 'white',
        played: 'otb',
        pgn: '1. e4 *1',
        addedAt: NOW.toISOString(),
        analysis: null,
        deviations: [],
      },
    ]);
    expect(JSON.stringify(data?.games)).not.toMatch(/Opp 2|fp-|contentHash/);
  });

  it('lists the games oldest added first', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await addImportedGames(db, 'a1', [storedGame(1)], NOW);
    await addImportedGames(db, 'a1', [storedGame(2)], T0);
    expect(
      (await settled(await exportAccount(db, 'a1', NOW)))?.games.map(
        (g) => g.black,
      ),
    ).toEqual(['Opp 2', 'Opp 1']);
  });

  it('reads the games in keyset pages, each game once and in order (#474)', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    for (const n of [1, 2, 3, 4, 5])
      await addImportedGames(
        db,
        'a1',
        [storedGame(n)],
        new Date(NOW.getTime() + n),
      );
    const read: string[] = [];
    for await (const game of exportedGameRows(db, 'a1', 2))
      read.push(game.black);
    expect(read).toEqual(['Opp 1', 'Opp 2', 'Opp 3', 'Opp 4', 'Opp 5']);
  });

  it("carries each game's saved analysis, null for a game without one (R-291)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await addImportedGames(db, 'a1', [storedGame(1)], NOW);
    await addImportedGames(db, 'a1', [storedGame(2)], T0);
    const { games } = await listImportedGames(
      db,
      'a1',
      {
        side: null,
        outcome: null,
        search: null,
        family: null,
        played: null,
        speed: null,
      },
      { offset: 0, limit: 5 },
    );
    const id = games.find((g) => g.black === 'Opp 1')?.id ?? '';
    const evaluations = [
      { score: { kind: 'cp', cp: 20 } as const, best: ['e2e4'] },
    ];
    await saveAnalysis(db, 'a1', id, {
      record: {
        engine: 'stockfish-19.0.1-lite',
        nodes: 400_000,
        parts: 4,
        evaluations,
      },
      now: NOW,
      positionCount: 1,
    });
    const data = await settled(await exportAccount(db, 'a1', NOW));
    expect(data?.games.map((g) => g.analysis)).toEqual([
      null,
      {
        engine: 'stockfish-19.0.1-lite',
        nodes: 400_000,
        parts: 4,
        analysedAt: NOW.toISOString(),
        evaluations,
      },
    ]);
    expect(JSON.stringify(data?.games)).not.toMatch(/label|accuracy|gameId/);
  });

  it('holds the picture and the onboarding time once they are set', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await client.query(
      `update accounts set image = 'https://example.lt/ruta.png' where id = 'a1'`,
    );
    await completeOnboarding(db, 'a1', { displayName: 'Rūta' }, NOW);
    expect((await exportAccount(db, 'a1', NOW))?.account).toEqual({
      email: 'ruta@example.lt',
      displayName: 'Rūta',
      image: 'https://example.lt/ruta.png',
      entitlement: 'free',
      onboardedAt: '2026-10-16T09:00:00.000Z',
      coachSince: null,
      createdAt: '2026-10-16T08:00:00.000Z',
    });
  });

  it("holds only the requester's active sessions, oldest first, never a token (R-89)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await db.insert(sessions).values([
      {
        id: 's-a1-phone',
        token: 'secret-phone',
        accountId: 'a1',
        expiresAt: new Date('2026-10-23T09:00:00Z'),
        ipAddress: '192.0.2.7',
        userAgent: 'Firefox',
        createdAt: new Date('2026-10-16T07:00:00Z'),
        updatedAt: NOW,
      },
      {
        id: 's-a1-expired',
        token: 'secret-expired',
        accountId: 'a1',
        expiresAt: new Date('2026-10-16T08:59:59Z'),
        ipAddress: '192.0.2.8',
        userAgent: 'Old browser',
        createdAt: new Date('2026-10-01T09:00:00Z'),
        updatedAt: NOW,
      },
      {
        id: 's-a1-ends-now',
        token: 'secret-ends-now',
        accountId: 'a1',
        expiresAt: NOW,
        createdAt: new Date('2026-10-02T09:00:00Z'),
        updatedAt: NOW,
      },
    ]);
    const data = await exportAccount(db, 'a1', NOW);
    expect(data?.sessions).toEqual([
      {
        ipAddress: '192.0.2.7',
        userAgent: 'Firefox',
        createdAt: '2026-10-16T07:00:00.000Z',
        expiresAt: '2026-10-23T09:00:00.000Z',
      },
      {
        ipAddress: null,
        userAgent: null,
        createdAt: '2026-10-16T08:00:00.000Z',
        expiresAt: '2027-01-14T08:00:00.000Z',
      },
    ]);
    expect(JSON.stringify(data)).not.toMatch(
      /secret|t-a1|t-a2|s-a1|Old browser|192\.0\.2\.8/,
    );
  });

  it("holds the requester's repertoires as PGN and their personal notes, never another account's (R-40, R-21)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    const stored = graphOf(LONDON);
    const id = await newRepertoire(db, {
      ownerId: 'a1',
      side: 'white',
      name: 'Londono sistema',
      graph: stored,
      now: RT0,
    });
    await newRepertoire(db, {
      ownerId: 'a2',
      side: 'black',
      name: 'Jono Sicilija',
      graph: graphOf('1. e4 c5 *', 'black'),
      now: RT0,
    });
    await setPersonalNote(db, {
      playerId: 'a1',
      repertoireId: id,
      moveKey: moveKey(START_KEY, 'd4'),
      text: 'Nepamiršti',
      now: RT0,
    });
    const data = await exportAccount(db, 'a1', NOW, {
      variationTitle: () => (c) => c.id,
    });
    expect(data?.repertoires.map((r) => [r.name, r.side, r.createdAt])).toEqual(
      [['Londono sistema', 'white', '2026-10-17T08:00:00.000Z']],
    );
    expect(data?.personalNotes).toEqual([
      {
        repertoire: 'Londono sistema',
        position: fenOf(START_KEY),
        san: 'd4',
        text: 'Nepamiršti',
        updatedAt: '2026-10-17T08:00:00.000Z',
      },
    ]);
    expect(JSON.stringify(data)).not.toMatch(/Jono Sicilija/);
    const pgn = data?.repertoires[0]?.pgn ?? '';
    expect(pgn).toContain('[Event "c1"]');
    const movesOf = (graph: RepertoireGraph) =>
      graph.moves.map((m) => [m.from, m.san, m.comment]);
    expect(movesOf(graphOf(pgn))).toEqual(movesOf(stored));
  });

  it('exports a note stored under a malformed move key by its raw key', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    const id = await newRepertoire(db, {
      ownerId: 'a1',
      side: 'white',
      name: 'Londono sistema',
      graph: graphOf(LONDON),
      now: RT0,
    });
    for (const key of ['be brūkšnio', `${START_KEY}|d4|d5`, '|d4']) {
      await client.query(
        `insert into personal_notes (player_account_id, repertoire_id, move_key, text, updated_at)
         values ('a1', $1, $2, 'Blogas raktas', $3)`,
        [id, key, RT0],
      );
    }
    const data = await exportAccount(db, 'a1', NOW);
    const exported = data?.personalNotes.map((n) => [
      n.position,
      n.san,
      n.text,
    ]);
    expect(exported).toHaveLength(3);
    expect(exported).toEqual(
      expect.arrayContaining([
        ['be brūkšnio', '', 'Blogas raktas'],
        [`${START_KEY}|d4|d5`, '', 'Blogas raktas'],
        ['|d4', '', 'Blogas raktas'],
      ]),
    );
  });

  it("exports the account's own Reviews and training results, as positions and moves (R-40)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    const d4 = moveKey(START_KEY, 'd4');
    const e4 = moveKey(START_KEY, 'e4');
    const learned = startReview(d4, T0);
    const lapsed = grade(startReview(e4, T0), 'lapse', NOW);
    await writeReview(db, 'a1', learned, { learnedAt: T0 });
    await writeReview(db, 'a1', lapsed, { skippedAt: T0 });
    await writeReview(db, 'a2', startReview(d4, NOW), { learnedAt: NOW });
    const results = [
      ['a1', d4, 'tracked', T0, true],
      ['a1', e4, 'lapse', NOW, false],
      ['a2', d4, 'pass', NOW, true],
    ] as const;
    for (const [playerId, key, kind, answeredAt, applied] of results)
      await db.insert(reviewResults).values({
        resultId: randomUUID(),
        playerId,
        moveKey: key,
        repertoireId: randomUUID(),
        kind,
        answeredAt,
        applied,
        receivedAt: NOW,
      });
    const data = await exportAccount(db, 'a1', NOW);
    const start = fenOf(START_KEY);
    expect(data?.training).toEqual({
      reviews: [
        {
          position: start,
          san: 'd4',
          due: learned.fsrs.due.toISOString(),
          learnedAt: T0.toISOString(),
          skippedAt: null,
          lapseTimes: [],
        },
        {
          position: start,
          san: 'e4',
          due: lapsed.fsrs.due.toISOString(),
          learnedAt: null,
          skippedAt: T0.toISOString(),
          lapseTimes: [NOW.toISOString()],
        },
      ],
      results: [
        {
          position: start,
          san: 'd4',
          kind: 'tracked',
          answeredAt: T0.toISOString(),
          applied: true,
        },
        {
          position: start,
          san: 'e4',
          kind: 'lapse',
          answeredAt: NOW.toISOString(),
          applied: false,
        },
      ],
      variations: [],
    });
  });

  it("exports the account's own variation learning, by repertoire name and plain variation title, oldest start first (R-276)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    const london = await newRepertoire(db, {
      ownerId: 'a1',
      side: 'white',
      name: 'Londono sistema',
      graph: graphOf(LONDON),
      now: RT0,
    });
    const sicilian = await newRepertoire(db, {
      ownerId: 'a2',
      side: 'black',
      name: 'Jono Sicilija',
      graph: graphOf('1. e4 c5 *', 'black'),
      now: RT0,
    });
    const variationIds = async (id: string) =>
      (
        await client.query(
          'select variation_id from variations where repertoire_id = $1 order by ord',
          [id],
        )
      ).rows.map((row: { variation_id: string }) => row.variation_id);
    const [first = '', second = ''] = await variationIds(london);
    const [theirs = ''] = await variationIds(sicilian);
    const rows = [
      ['a1', london, second, NOW, null],
      ['a1', london, first, T0, NOW],
      ['a2', london, first, T0, null],
      ['a2', sicilian, theirs, T0, null],
    ] as const;
    for (const row of rows)
      await client.query(
        `insert into variation_learning (player_id, repertoire_id, variation_id, started_at, completed_at)
         values ($1, $2, $3, $4, $5)`,
        [...row],
      );
    const data = await exportAccount(db, 'a1', NOW, {
      variationTitle: (graph) => (variation) =>
        `Skyrius ${String(graph.variations.findIndex((c) => c.id === variation.id) + 1)}`,
    });
    expect(data?.training.variations).toEqual([
      {
        repertoire: 'Londono sistema',
        variation: 'Skyrius 1',
        startedAt: T0.toISOString(),
        completedAt: NOW.toISOString(),
      },
      {
        repertoire: 'Londono sistema',
        variation: 'Skyrius 2',
        startedAt: NOW.toISOString(),
        completedAt: null,
      },
    ]);
    expect(JSON.stringify(data)).not.toMatch(
      new RegExp(`Jono Sicilija|${london}|${sicilian}`),
    );
    const untitled = await exportAccount(db, 'a1', NOW);
    // With no titles given, variations are called as exportPgn calls them:
    // by their name source, here the ECO code the import derived.
    expect(untitled?.training.variations.map((c) => c.variation)).toEqual([
      'D00',
      'A48',
    ]);
    expect(untitled?.repertoires[0]?.pgn).toContain('[Event "D00"]');
  });

  it('returns undefined for an unknown account', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    expect(await exportAccount(db, 'nobody', NOW)).toBeUndefined();
  });
});

describe('coaching rows on delete and export', () => {
  const LATER = new Date('2026-10-16T10:00:00Z');
  const WEEK = 7 * 24 * 60 * 60 * 1000;

  const coachingCounts = async (): Promise<unknown> =>
    (
      await client.query(`select
        (select count(*) from coach_links)::int as links,
        (select count(*) from groups)::int as groups,
        (select count(*) from group_members)::int as members,
        (select count(*) from invites)::int as invites`)
    ).rows[0];

  const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
  const iso = (seconds: number) => at(seconds).toISOString();
  const expiry = (seconds: number) =>
    new Date(at(seconds).getTime() + WEEK).toISOString();

  async function invite(
    kind: 'personal' | 'group',
    groupId: string | null,
    now: Date,
  ) {
    const made = await createInvite(db, { coachId: 'c', kind, groupId, now });
    if (!made.ok) throw new Error(made.refusal.reason);
    return { ...made.value, hash: inviteTokenHash(made.value.token) };
  }

  /**
   * Coach c (display name "Treneris") with players p1 and p2 in "Mano";
   * p1 used a personal invite, a group invite is open, and one more
   * personal invite is revoked.
   */
  async function seedCoaching() {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    await seedPlayer(db, 'p2', 'p2@example.lt');
    await client.query(
      `update accounts set display_name = 'Treneris' where id = 'c'`,
    );
    const groupId = await seedGroup(db, 'c', 'Mano');
    const personal = await invite('personal', null, at(0));
    const group = await invite('group', groupId, at(1));
    const revoked = await invite('personal', null, at(2));
    await acceptInvite(db, personal.token, 'p1', NOW);
    await acceptInvite(db, group.token, 'p1', NOW);
    await acceptInvite(db, group.token, 'p2', LATER);
    await revokeInvite(db, 'c', revoked.inviteId, LATER);
    return { personal, group, revoked };
  }

  it('deleting a coach removes their links, groups, memberships and invites, and no player', async () => {
    await seedCoaching();
    await deleteAccount(db, 'c');
    expect(await coachingCounts()).toEqual({
      links: 0,
      groups: 0,
      members: 0,
      invites: 0,
    });
    expect(await findAccountById(db, 'p1')).toBeDefined();
    expect(await findAccountById(db, 'p2')).toBeDefined();
  });

  it('deleting a player removes their link and memberships and keeps the used invite without them', async () => {
    await seedCoaching();
    await deleteAccount(db, 'p1');
    expect(
      (await client.query('select player_id from coach_links')).rows,
    ).toEqual([{ player_id: 'p2' }]);
    expect(
      (await client.query('select player_id from group_members')).rows,
    ).toEqual([{ player_id: 'p2' }]);
    expect(
      (
        await client.query(
          `select used_by, used_at from invites where kind = 'personal' and used_at is not null`,
        )
      ).rows,
    ).toEqual([{ used_by: null, used_at: NOW }]);
    expect(await coachingCounts()).toMatchObject({ groups: 1, invites: 3 });
  });

  it("exports a player's coach links with their groups (R-106)", async () => {
    await seedCoaching();
    const data = await exportAccount(db, 'p1', LATER);
    expect(data?.account.coachSince).toBeNull();
    expect(data?.coaching).toEqual({
      coaches: [
        {
          displayName: 'Treneris',
          linkedAt: NOW.toISOString(),
          groups: ['Mano'],
        },
      ],
      groups: [],
      invites: [],
      shares: [],
      coachNotes: [],
      assignments: [],
      forkOffers: [],
    });
  });

  it("exports a player's shares and a coach's notes, each to its own account only (R-106, R-126)", async () => {
    await seedCoaching();
    const id = await newRepertoire(db, {
      ownerId: 'p1',
      side: 'white',
      name: 'Londono sistema',
      graph: graphOf(LONDON),
      now: RT0,
    });
    expect(
      await shareRepertoire(db, {
        ownerId: 'p1',
        repertoireId: id,
        coachId: 'c',
        now: LATER,
      }),
    ).toEqual({ ok: true, value: undefined });
    const d4 = moveKey(START_KEY, 'd4');
    for (const [text, now] of [
      ['Pirmas', NOW],
      ['Antras', LATER],
    ] as const)
      await upsertCoachNote(db, {
        coachId: 'c',
        playerId: 'p1',
        repertoireId: id,
        moveKey: d4,
        text,
        now,
      });
    const player = await exportAccount(db, 'p1', LATER);
    expect(player?.coaching.shares).toEqual([
      {
        repertoire: 'Londono sistema',
        coach: 'Treneris',
        sharedAt: LATER.toISOString(),
      },
    ]);
    expect(player?.coaching.coachNotes).toEqual([]);
    const coach = await exportAccount(db, 'c', LATER);
    expect(coach?.coaching.shares).toEqual([]);
    expect(coach?.coaching.coachNotes).toEqual([
      {
        position: fenOf(START_KEY),
        san: 'd4',
        text: 'Antras',
        createdAt: NOW.toISOString(),
        updatedAt: LATER.toISOString(),
      },
    ]);
  });

  it("exports a coach's groups and invites with their state and dates, never a token (R-106)", async () => {
    const { personal, group, revoked } = await seedCoaching();
    const data = await exportAccount(db, 'c', LATER);
    expect(data?.account.coachSince).toBe(T0.toISOString());
    expect(data?.coaching).toEqual({
      coaches: [],
      groups: [{ name: 'Mano', createdAt: T0.toISOString() }],
      invites: [
        {
          kind: 'personal',
          groupName: null,
          state: 'used',
          createdAt: iso(0),
          expiresAt: expiry(0),
          revokedAt: null,
          usedAt: NOW.toISOString(),
        },
        {
          kind: 'group',
          groupName: 'Mano',
          state: 'active',
          createdAt: iso(1),
          expiresAt: expiry(1),
          revokedAt: null,
          usedAt: null,
        },
        {
          kind: 'personal',
          groupName: null,
          state: 'revoked',
          createdAt: iso(2),
          expiresAt: expiry(2),
          revokedAt: LATER.toISOString(),
          usedAt: null,
        },
      ],
      shares: [],
      coachNotes: [],
      assignments: [],
      forkOffers: [],
    });
    const text = JSON.stringify(data);
    for (const made of [personal, group, revoked]) {
      expect(text).not.toContain(made.token);
      expect(text).not.toContain(made.hash);
      expect(text).not.toContain(made.inviteId);
    }
    expect(text).not.toMatch(/p1|p2/);
  });
});
