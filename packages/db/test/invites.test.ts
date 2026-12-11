import {
  COACH_REFUSALS,
  INVITE_REFUSALS,
  inviteState,
  OPEN_INVITE_LIMIT,
  type InviteKind,
} from '@mychess/domain';
import { describe, expect, it } from 'vitest';
import { allCoachInvites, openInviteCount } from '../src/invites';
import {
  acceptInvite,
  coachGroupPage,
  coachInvites,
  createInvite,
  inviteTeaser,
  leaveGroup,
  previewInvite,
  revokeInvite,
  unlink,
} from '../src';
import { openGroupInvite } from '../src/invites';
import { forkOffers } from '../src/assignment-schema';
import { inviteTokenHash } from '../src/invite-token';
import { useTestDatabase } from '../src/testing';
import {
  offersOf,
  seedAssignment,
  seedRepertoire,
} from './support/assignments';
import {
  openTransaction,
  seedCoach,
  seedGroup,
  seedLink,
  seedLinks,
  seedMember,
  seedPlayer,
  someoneWaitsForALock,
  T0,
} from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { countStatements } from './support/statements';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-10-16T09:00:00Z');
const WEEK = 7 * 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(NOW.getTime() + ms);

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

/** Makes an invite and returns its raw token (and id). */
async function invite(
  kind: InviteKind = 'personal',
  groupId: string | null = null,
  coachId = 'c',
  now = NOW,
): Promise<{ token: string; inviteId: string; hash: string }> {
  const made = await createInvite(db, { coachId, kind, groupId, now });
  if (!made.ok) throw new Error(made.refusal.reason);
  return { ...made.value, hash: inviteTokenHash(made.value.token) };
}

const accept = (token: string, playerId: string, now = NOW) =>
  acceptInvite(db, token, playerId, now);

const query = async (
  text: string,
  params: unknown[] = [],
): Promise<unknown[]> =>
  (await client.query<Record<string, unknown>>(text, params)).rows;

const linksOf = async (coachId: string): Promise<number> =>
  must(
    (
      await client.query<{ n: number }>(
        'select count(*)::int as n from coach_links where coach_id = $1',
        [coachId],
      )
    ).rows[0],
  ).n;

const refused = (reason: string) => ({ ok: false, refusal: { reason } });

describe('createInvite', () => {
  it('returns the raw token once and stores only its hash, valid for 7 days', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const made = await createInvite(db, {
      coachId: 'c',
      kind: 'personal',
      groupId: null,
      now: NOW,
    });
    if (!made.ok) throw new Error('refused');
    const { token, inviteId, expiresAt } = made.value;
    // The expiry it was stored with, for "works until" beside the link.
    expect(expiresAt).toEqual(at(WEEK));
    expect(await query('select id, token_hash from invites')).toEqual([
      { id: inviteId, token_hash: inviteTokenHash(token) },
    ]);
    expect(
      await query(
        'select count(*)::int as n from invites where token_hash = $1',
        [token],
      ),
    ).toEqual([{ n: 0 }]);
    expect(
      await query(
        'select coach_id, kind, group_id, created_at, expires_at, revoked_at, used_at, used_by from invites',
      ),
    ).toEqual([
      {
        coach_id: 'c',
        kind: 'personal',
        group_id: null,
        created_at: NOW,
        expires_at: at(WEEK),
        revoked_at: null,
        used_at: null,
        used_by: null,
      },
    ]);
  });

  it("makes a group invite for the coach's own group (R-110)", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    await invite('group', groupId);
    expect(await query('select kind, group_id from invites')).toEqual([
      { kind: 'group', group_id: groupId },
    ]);
  });

  it('keeps one live link per group: a new group invite revokes the group’s earlier open ones (R-233)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    const saturday = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const sunday = await seedGroup(db, 'c', 'Sekmadienio grupė');
    const old = await invite('group', saturday);
    await invite('group', sunday);
    await invite();
    expect(await openInviteCount(db, 'c', at(1000))).toBe(3);
    const fresh = await invite('group', saturday, 'c', at(1000));
    // The earlier link alone is closed, as a Revoke would close it; the
    // other group's and the personal one stay open.
    expect(
      await query(
        'select id, revoked_at from invites where revoked_at is not null',
      ),
    ).toEqual([{ id: old.inviteId, revoked_at: at(1000) }]);
    expect(await openInviteCount(db, 'c', at(1000))).toBe(3);
    expect(await accept(old.token, 'p', at(2000))).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect((await accept(fresh.token, 'p', at(2000))).ok).toBe(true);
  });

  it('leaves the group’s open link when a new one is refused at the limit (R-114, R-233)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const old = await invite('group', groupId);
    for (let n = 1; n < OPEN_INVITE_LIMIT; n += 1) await invite();
    expect(
      await createInvite(db, {
        coachId: 'c',
        kind: 'group',
        groupId,
        now: NOW,
      }),
    ).toEqual(refused(COACH_REFUSALS.inviteLimit));
    expect(
      await query('select revoked_at from invites where id = $1', [
        old.inviteId,
      ]),
    ).toEqual([{ revoked_at: null }]);
  });

  it('refuses an account without Coach mode', async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    expect(
      await createInvite(db, {
        coachId: 'p',
        kind: 'personal',
        groupId: null,
        now: NOW,
      }),
    ).toEqual(refused(COACH_REFUSALS.notCoach));
    expect(await query('select id from invites')).toEqual([]);
  });

  it('refuses an unknown account', async () => {
    expect(
      await createInvite(db, {
        coachId: 'nobody',
        kind: 'personal',
        groupId: null,
        now: NOW,
      }),
    ).toEqual(refused(COACH_REFUSALS.notCoach));
  });

  it("refuses another coach's group and inserts nothing", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'c2', 'coach2@example.lt');
    const foreign = await seedGroup(db, 'c2', 'Kita');
    for (const kind of ['group', 'personal'] as const)
      expect(
        await createInvite(db, {
          coachId: 'c',
          kind,
          groupId: foreign,
          now: NOW,
        }),
      ).toEqual(refused(COACH_REFUSALS.groupNotFound));
    expect(await query('select id from invites')).toEqual([]);
  });
});

/**
 * Seeds `count` personal invites of `coachId` with these columns, made one
 * second apart from `createdAt` (T0 by default).
 */
async function seedInvites(
  coachId: string,
  count: number,
  state: {
    expiresAt?: Date;
    revokedAt?: Date;
    usedAt?: Date;
    createdAt?: Date;
  } = {},
): Promise<void> {
  await client.query(
    `insert into invites (coach_id, kind, token_hash, expires_at, revoked_at, used_at, created_at)
     select $1, 'personal', md5($1 || $2 || i) || md5(i::text || $2 || $1), $3, $4, $5,
       $6::timestamptz + i * interval '1 second'
     from generate_series(1, $7::int) as i`,
    [
      coachId,
      JSON.stringify(state),
      state.expiresAt ?? at(WEEK),
      state.revokedAt ?? null,
      state.usedAt ?? null,
      state.createdAt ?? T0,
      count,
    ],
  );
}

const openInvitesOf = async (coachId: string): Promise<unknown[]> =>
  query(
    `select count(*)::int as n from invites
     where coach_id = $1 and revoked_at is null and used_at is null and expires_at > $2`,
    [coachId, NOW],
  );

const personal = (coachId: string) => ({
  coachId,
  kind: 'personal' as const,
  groupId: null,
  now: NOW,
});

describe('createInvite at the open invite limit (R-114: 50)', () => {
  it('refuses the 51st open invite and inserts nothing', async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedInvites('c', 49);
    expect((await createInvite(db, personal('c'))).ok).toBe(true);
    expect(await createInvite(db, personal('c'))).toEqual(
      refused(COACH_REFUSALS.inviteLimit),
    );
    expect(await query('select count(*)::int as n from invites')).toEqual([
      { n: 50 },
    ]);
  });

  it('counts neither revoked, used nor expired invites, nor those of another coach', async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedCoach(db, 'd', 'd@example.lt');
    await seedInvites('c', 49);
    await seedInvites('c', 1, { revokedAt: T0 });
    await seedInvites('c', 1, { usedAt: T0 });
    // Expired at the very moment of the request: inviteState says expired.
    await seedInvites('c', 1, { expiresAt: NOW });
    await seedInvites('d', 50);
    expect((await createInvite(db, personal('c'))).ok).toBe(true);
    expect(await openInvitesOf('c')).toEqual([{ n: 50 }]);
  });

  it('counts an invite that expires just after the request', async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedInvites('c', 49);
    await seedInvites('c', 1, { expiresAt: at(1) });
    expect(await createInvite(db, personal('c'))).toEqual(
      refused(COACH_REFUSALS.inviteLimit),
    );
  });

  it('refuses an account without Coach mode before counting', async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedInvites('p', 50);
    expect(await createInvite(db, personal('p'))).toEqual(
      refused(COACH_REFUSALS.notCoach),
    );
  });

  // Each run starts from scratch, so an unlocked count that slips through
  // once is caught on another run.
  it.each([1, 2, 3, 4, 5])(
    'ends with exactly 50 open invites when two creations race at 49, run %i',
    async (run) => {
      const coach = `c${String(run)}`;
      await seedCoach(db, coach, `${coach}@example.lt`);
      await seedInvites(coach, 49);
      const results = await Promise.all([
        createInvite(db, personal(coach)),
        createInvite(db, personal(coach)),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([
        refused(COACH_REFUSALS.inviteLimit),
      ]);
      expect(await openInvitesOf(coach)).toEqual([{ n: 50 }]);
    },
  );
});

describe("the SQL open-invite filter and the domain's inviteState", () => {
  // Every state inviteState knows, with the expiry boundaries. A used group
  // invite cannot be stored (invites_used_personal), so it is not here.
  const table: [
    string,
    { expiresAt?: Date; revokedAt?: Date; usedAt?: Date },
  ][] = [
    ['personal, active', {}],
    ['group, active', {}],
    ['personal, expires 1 ms after now', { expiresAt: at(1) }],
    ['personal, expires at now', { expiresAt: NOW }],
    ['group, expired before now', { expiresAt: at(-1) }],
    ['personal, used', { usedAt: T0 }],
    ['personal, used and expired', { usedAt: T0, expiresAt: at(-1) }],
    ['personal, revoked', { revokedAt: T0 }],
    ['group, revoked', { revokedAt: T0 }],
    ['personal, revoked and used', { revokedAt: T0, usedAt: T0 }],
  ];

  it('counts as open exactly the invites inviteState calls active', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    for (const [i, [name, s]] of table.entries())
      await client.query(
        `insert into invites (coach_id, kind, group_id, token_hash, expires_at, revoked_at, used_at, created_at)
         values ('c', $1, $2, md5($3) || md5($3 || 'x'), $4, $5, $6, $7)`,
        [
          name.startsWith('group') ? 'group' : 'personal',
          name.startsWith('group') ? groupId : null,
          String(i),
          s.expiresAt ?? at(WEEK),
          s.revokedAt ?? null,
          s.usedAt ?? null,
          T0,
        ],
      );
    const active = (await allCoachInvites(db, 'c')).filter(
      (row) => inviteState(row, NOW) === 'active',
    );
    expect(active).toHaveLength(3);
    expect(await openInviteCount(db, 'c', NOW)).toBe(active.length);
    // The listing gives exactly those: SQL picks, inviteState agrees (#448).
    const listed = await coachInvites(db, 'c', NOW);
    expect(listed.map((row) => row.id).sort()).toEqual(
      active.map((row) => row.id).sort(),
    );
  });
});

describe('acceptInvite', () => {
  it('links the player through a group invite, adds the membership and keeps the invite open (R-98)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    await seedPlayer(db, 'p2', 'p2@example.lt');
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const { token } = await invite('group', groupId);
    expect(await accept(token, 'p1')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId },
    });
    expect(await accept(token, 'p2')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId },
    });
    expect(
      await query(
        'select coach_id, player_id, created_at from coach_links order by player_id',
      ),
    ).toEqual([
      { coach_id: 'c', player_id: 'p1', created_at: NOW },
      { coach_id: 'c', player_id: 'p2', created_at: NOW },
    ]);
    expect(
      await query(
        'select group_id, player_id, joined_at from group_members order by player_id',
      ),
    ).toEqual([
      { group_id: groupId, player_id: 'p1', joined_at: NOW },
      { group_id: groupId, player_id: 'p2', joined_at: NOW },
    ]);
    expect(await query('select used_at, used_by from invites')).toEqual([
      { used_at: null, used_by: null },
    ]);
  });

  it('uses a personal invite once (checklist 5)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    await seedPlayer(db, 'p2', 'p2@example.lt');
    const { token } = await invite();
    expect(await accept(token, 'p1')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId: null },
    });
    expect(await accept(token, 'p2', at(1000))).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect(await query('select used_at, used_by from invites')).toEqual([
      { used_at: NOW, used_by: 'p1' },
    ]);
    expect(await query('select player_id from coach_links')).toEqual([
      { player_id: 'p1' },
    ]);
    expect(await query('select player_id from group_members')).toEqual([]);
  });

  it('puts the player into the group a personal invite names (R-110)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const { token } = await invite('personal', groupId);
    expect(await accept(token, 'p1')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId },
    });
    expect(await query('select player_id from group_members')).toEqual([
      { player_id: 'p1' },
    ]);
  });

  it.each([
    ['expired, at the expiry', 'expired'],
    ['revoked', 'revoked'],
    ['unknown', 'unknown'],
  ])('refuses an invite that is %s and changes nothing', async (_, how) => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token, inviteId } = await invite();
    if (how === 'revoked') await revokeInvite(db, 'c', inviteId, NOW);
    const before = await query('select * from invites');
    const result =
      how === 'expired'
        ? await accept(token, 'p1', at(WEEK))
        : await accept(how === 'unknown' ? 'f'.repeat(43) : token, 'p1');
    expect(result).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(await query('select * from invites')).toEqual(before);
    expect(await linksOf('c')).toBe(0);
  });

  it('accepts an invite just before its expiry', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    expect((await accept(token, 'p1', at(WEEK - 1))).ok).toBe(true);
  });

  it('refuses the stored hash in place of the token', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { hash } = await invite();
    expect(await accept(hash, 'p1')).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(await linksOf('c')).toBe(0);
  });

  it('refuses a malformed token without a lookup', async () => {
    let result: unknown;
    const sent = await countStatements(async () => {
      result = await accept('not a token', 'p1');
    });
    expect(result).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(sent).toBe(0);
  });

  it('refuses an invite whose coach is not the coach it locked', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'c2', 'coach2@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    // acceptInvite learns coach 'c' unlocked, then waits for c's row; the
    // invite moves to 'c2' meanwhile, so c's lock no longer covers it.
    const holding = await openTransaction(client, [
      `select id from accounts where id = 'c' for no key update`,
    ]);
    const accepting = accept(token, 'p1');
    await someoneWaitsForALock(client);
    await holding.finish(`update invites set coach_id = 'c2'`);
    expect(await accepting).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(await query('select coach_id, player_id from coach_links')).toEqual(
      [],
    );
  });

  it("refuses the coach's own invite", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { token } = await invite();
    expect(await accept(token, 'c')).toEqual(
      refused(INVITE_REFUSALS.ownInvite),
    );
    expect(await query('select used_by from invites')).toEqual([
      { used_by: null },
    ]);
  });

  it('refuses an invite from a disabled coach as not valid (R-108)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    await client.query(`update accounts set disabled_at = $1 where id = 'c'`, [
      NOW,
    ]);
    expect(await accept(token, 'p1')).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(await linksOf('c')).toBe(0);
  });

  it('refuses an invite from an account that left Coach mode as not valid', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    await client.query(`update accounts set coach_since = null`);
    expect(await accept(token, 'p1')).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(await linksOf('c')).toBe(0);
  });

  it('refuses the 31st player (R-70)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedLinks(db, 'c', 30);
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    expect(await accept(token, 'p1')).toEqual(
      refused(INVITE_REFUSALS.coachFull),
    );
    expect(await linksOf('c')).toBe(30);
    expect(await query('select used_by from invites')).toEqual([
      { used_by: null },
    ]);
  });

  it('adds an already linked player to the group without a second link, even at 30 players', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedLinks(db, 'c', 30);
    const groupId = await seedGroup(db, 'c', 'Mano');
    const { token } = await invite('group', groupId);
    expect(await accept(token, 'c-p-1')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId },
    });
    expect(await linksOf('c')).toBe(30);
    expect(await query('select player_id from group_members')).toEqual([
      { player_id: 'c-p-1' },
    ]);
    expect(
      await query(
        `select created_at from coach_links where player_id = 'c-p-1'`,
      ),
    ).toEqual([{ created_at: T0 }]);
  });

  it('marks a personal invite used by an already linked player', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    await seedLink(db, 'c', 'p1');
    const { token } = await invite();
    expect((await accept(token, 'p1')).ok).toBe(true);
    expect(await query('select used_by from invites')).toEqual([
      { used_by: 'p1' },
    ]);
  });

  it('accepting a group the player is already in changes nothing', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const { token } = await invite('group', groupId);
    await accept(token, 'p1');
    expect((await accept(token, 'p1', at(1000))).ok).toBe(true);
    expect(await query('select joined_at from group_members')).toEqual([
      { joined_at: NOW },
    ]);
  });

  // Each run starts from scratch, so an unlocked implementation that slips
  // through once is caught on another run.
  it.each([1, 2, 3, 4, 5])(
    'lets only one of two players in at 29 players, run %i (plan decision 1)',
    async (run) => {
      const coach = `c${String(run)}`;
      await seedCoach(db, coach, `${coach}@example.lt`);
      await seedLinks(db, coach, 29);
      await seedPlayer(db, `${coach}-a`, `${coach}-a@example.lt`);
      await seedPlayer(db, `${coach}-b`, `${coach}-b@example.lt`);
      const first = await invite('personal', null, coach);
      const second = await invite('personal', null, coach);
      const results = await Promise.all([
        accept(first.token, `${coach}-a`),
        accept(second.token, `${coach}-b`),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([
        refused(INVITE_REFUSALS.coachFull),
      ]);
      expect(await linksOf(coach)).toBe(30);
    },
  );

  it.each([1, 2, 3, 4, 5])(
    'lets only one of two players use a personal invite at once, run %i',
    async (run) => {
      const coach = `c${String(run)}`;
      await seedCoach(db, coach, `${coach}@example.lt`);
      await seedPlayer(db, `${coach}-a`, `${coach}-a@example.lt`);
      await seedPlayer(db, `${coach}-b`, `${coach}-b@example.lt`);
      const { token } = await invite('personal', null, coach);
      const results = await Promise.all([
        accept(token, `${coach}-a`),
        accept(token, `${coach}-b`),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([
        refused(INVITE_REFUSALS.invalid),
      ]);
      expect(await linksOf(coach)).toBe(1);
    },
  );
});

describe('revokeInvite', () => {
  it("revokes the coach's own invite", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { inviteId } = await invite();
    expect(await revokeInvite(db, 'c', inviteId, at(1000))).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await query('select revoked_at from invites')).toEqual([
      { revoked_at: at(1000) },
    ]);
  });

  it("refuses another coach's invite and changes nothing", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'c2', 'coach2@example.lt');
    const { inviteId } = await invite();
    expect(await revokeInvite(db, 'c2', inviteId, NOW)).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect(await query('select revoked_at from invites')).toEqual([
      { revoked_at: null },
    ]);
  });

  it('refuses a malformed invite id', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await invite();
    expect(await revokeInvite(db, 'c', 'not-a-uuid', NOW)).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
  });

  it('refuses a second revoke and keeps the first time', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { inviteId } = await invite();
    await revokeInvite(db, 'c', inviteId, NOW);
    expect(await revokeInvite(db, 'c', inviteId, at(1000))).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect(await query('select revoked_at from invites')).toEqual([
      { revoked_at: NOW },
    ]);
  });

  it('refuses a used invite and leaves it used', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token, inviteId } = await invite();
    expect((await accept(token, 'p1')).ok).toBe(true);
    const before = await query('select * from invites');
    expect(await revokeInvite(db, 'c', inviteId, at(1000))).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect(await query('select * from invites')).toEqual(before);
  });

  it('refuses an expired invite and leaves it expired', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { inviteId } = await invite();
    expect(await revokeInvite(db, 'c', inviteId, at(WEEK))).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
    expect(await query('select revoked_at from invites')).toEqual([
      { revoked_at: null },
    ]);
  });

  it('revokes a group invite that has been used, as it stays open', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Grupė');
    const { token, inviteId } = await invite('group', groupId);
    expect((await accept(token, 'p1')).ok).toBe(true);
    expect((await revokeInvite(db, 'c', inviteId, at(1000))).ok).toBe(true);
  });
});

describe('previewInvite', () => {
  it("shows an active invite's coach and group", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const { token } = await invite('group', groupId);
    expect(await previewInvite(db, token, 'p1', NOW)).toEqual({
      ok: true,
      value: {
        state: 'active',
        coachDisplayName: 'Name c',
        groupName: 'Šeštadienio grupė',
        kind: 'group',
        assignments: [],
      },
    });
    expect(await linksOf('c')).toBe(0);
  });

  it('shows a personal invite without a group', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    expect(await previewInvite(db, token, 'p1', NOW)).toEqual({
      ok: true,
      value: {
        state: 'active',
        coachDisplayName: 'Name c',
        groupName: null,
        kind: 'personal',
        assignments: [],
      },
    });
  });

  describe("a group invite's assignments (R-236) - SECURITY", () => {
    /** A repertoire of `c` named `name`, assigned to `target`. */
    async function assign(
      name: string,
      target: { groupId: string } | { playerId: string },
      deadline?: string,
    ): Promise<void> {
      const repertoireId = await newRepertoire(db, {
        ownerId: 'c',
        side: 'white',
        name,
        graph: graphOf('1. e4 c6 *'),
        now: T0,
      });
      await seedAssignment(db, {
        coachId: 'c',
        repertoireId,
        target,
        now: T0,
        ...(deadline === undefined ? {} : { deadline }),
      });
    }

    it("lists only that group's assignments, by name, with deadlines", async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      await seedPlayer(db, 'p2', 'p2@example.lt');
      await seedLink(db, 'c', 'p2');
      const groupId = await seedGroup(db, 'c', 'Mano');
      const other = await seedGroup(db, 'c', 'Kita');
      await assign('Caro-Kann basics', { groupId }, '2026-12-20');
      await assign('Alapin', { groupId });
      await assign('Elsewhere', { groupId: other });
      await assign('Personal', { playerId: 'p2' });
      const { token } = await invite('group', groupId);
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual({
        ok: true,
        value: {
          state: 'active',
          coachDisplayName: 'Name c',
          groupName: 'Mano',
          kind: 'group',
          assignments: [
            // Name and deadline only: no repertoire id (R-236).
            { repertoireName: 'Alapin', deadline: null },
            { repertoireName: 'Caro-Kann basics', deadline: '2026-12-20' },
          ],
        },
      });
    });

    it('lists the assignments of the group a personal invite names, as accepting joins it (R-110)', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const groupId = await seedGroup(db, 'c', 'Mano');
      await assign('Alapin', { groupId });
      const { token } = await invite('personal', groupId);
      expect(await previewInvite(db, token, 'p1', NOW)).toMatchObject({
        ok: true,
        value: {
          state: 'active',
          kind: 'personal',
          assignments: [{ repertoireName: 'Alapin', deadline: null }],
        },
      });
    });

    it('lists nothing for an invalid group invite: the refusal only', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const groupId = await seedGroup(db, 'c', 'Mano');
      await assign('Alapin', { groupId });
      const { token, inviteId } = await invite('group', groupId);
      await revokeInvite(db, 'c', inviteId, NOW);
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual(
        refused(INVITE_REFUSALS.invalid),
      );
    });
  });

  describe('to the account it already serves (#329) - SECURITY', () => {
    const ACCEPTED = (groupName: string | null) => ({
      ok: true,
      value: { state: 'accepted', coachDisplayName: 'Name c', groupName },
    });

    it('says a personal invite was accepted to the player who used it, even once revoked or expired', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const { token, inviteId } = await invite();
      await accept(token, 'p1');
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual(ACCEPTED(null));
      expect(await previewInvite(db, token, 'p1', at(WEEK))).toEqual(
        ACCEPTED(null),
      );
      await revokeInvite(db, 'c', inviteId, NOW);
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual(ACCEPTED(null));
    });

    it('falls back to the usual answer for the player who used a personal invite once unlinked', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const { token } = await invite();
      await accept(token, 'p1');
      expect(await unlink(db, 'c', 'p1', NOW)).toMatchObject({ ok: true });
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual(
        refused(INVITE_REFUSALS.invalid),
      );
    });

    it('says a group invite was accepted to a linked member of its group', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const groupId = await seedGroup(db, 'c', 'Mano');
      const { token } = await invite('group', groupId);
      await accept(token, 'p1');
      expect(await previewInvite(db, token, 'p1', NOW)).toEqual(
        ACCEPTED('Mano'),
      );
    });

    it('shows a group invite as active, not accepted, to a linked player who left its group', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      const groupId = await seedGroup(db, 'c', 'Mano');
      const { token } = await invite('group', groupId);
      await accept(token, 'p1');
      expect(await leaveGroup(db, 'p1', groupId, NOW)).toEqual({
        ok: true,
        value: undefined,
      });
      expect(await linksOf('c')).toBe(1);
      expect(await previewInvite(db, token, 'p1', NOW)).toMatchObject({
        ok: true,
        value: { state: 'active', groupName: 'Mano' },
      });
    });

    it('shows a group invite as active to a linked player outside its group', async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      await seedLink(db, 'c', 'p1');
      const groupId = await seedGroup(db, 'c', 'Mano');
      const other = await seedGroup(db, 'c', 'Kita');
      await seedMember(db, 'c', other, 'p1');
      const { token } = await invite('group', groupId);
      expect(await previewInvite(db, token, 'p1', NOW)).toMatchObject({
        ok: true,
        value: { state: 'active', groupName: 'Mano' },
      });
    });

    it("shows a group invite as before to an unlinked account, and another's used personal invite as invalid", async () => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      await seedPlayer(db, 'p2', 'p2@example.lt');
      const groupId = await seedGroup(db, 'c', 'Mano');
      const group = await invite('group', groupId);
      await accept(group.token, 'p1');
      expect(await previewInvite(db, group.token, 'p2', NOW)).toMatchObject({
        ok: true,
        value: { state: 'active' },
      });
      const personal = await invite();
      await accept(personal.token, 'p1');
      expect(await previewInvite(db, personal.token, 'p2', NOW)).toEqual(
        refused(INVITE_REFUSALS.invalid),
      );
    });
  });

  it.each(['unknown', 'expired', 'used', 'revoked'])(
    'answers the same "not valid" for a %s invite',
    async (how) => {
      await seedCoach(db, 'c', 'coach@example.lt');
      await seedPlayer(db, 'p1', 'p1@example.lt');
      await seedPlayer(db, 'p2', 'p2@example.lt');
      const { token, inviteId } = await invite();
      if (how === 'used') await accept(token, 'p2');
      if (how === 'revoked') await revokeInvite(db, 'c', inviteId, NOW);
      const asked = how === 'unknown' ? 'e'.repeat(43) : token;
      const now = how === 'expired' ? at(WEEK) : NOW;
      expect(await previewInvite(db, asked, 'p1', now)).toEqual(
        refused(INVITE_REFUSALS.invalid),
      );
    },
  );

  it('refuses the stored hash in place of the token', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { hash } = await invite();
    expect(await previewInvite(db, hash, 'p1', NOW)).toEqual(
      refused(INVITE_REFUSALS.invalid),
    );
  });

  it('refuses a malformed token without a lookup', async () => {
    let result: unknown;
    const sent = await countStatements(async () => {
      result = await previewInvite(db, 'not a token', 'p1', NOW);
    });
    expect(result).toEqual(refused(INVITE_REFUSALS.invalid));
    expect(sent).toBe(0);
  });

  it("passes the coach's other refusals through", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedLinks(db, 'c', 30);
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token } = await invite();
    expect(await previewInvite(db, token, 'c', NOW)).toEqual(
      refused(INVITE_REFUSALS.ownInvite),
    );
    expect(await previewInvite(db, token, 'p1', NOW)).toEqual(
      refused(INVITE_REFUSALS.coachFull),
    );
    expect(await previewInvite(db, token, 'c-p-1', NOW)).toMatchObject({
      ok: true,
    });
  });
});

describe('inviteTeaser (R-235) - SECURITY', () => {
  it('names the coach of a valid personal invite, with no group', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { token } = await invite();
    expect(await inviteTeaser(db, token, NOW)).toStrictEqual({
      coachDisplayName: 'Name c',
      groupName: null,
    });
  });

  it('names the coach and the group of a valid group invite, and nothing else', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedLinks(db, 'c', 2);
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const { token, hash } = await invite('group', groupId);
    const teaser = await inviteTeaser(db, token, NOW);
    expect(teaser).toStrictEqual({
      coachDisplayName: 'Name c',
      groupName: 'Šeštadienio grupė',
    });
    const text = JSON.stringify(teaser);
    for (const secret of [token, hash, 'coach@example.lt', 'c-p-1'])
      expect(text).not.toContain(secret);
  });

  it('names the group a valid personal invite names, as accepting joins it (R-110, R-236 reading)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const { token } = await invite('personal', groupId);
    expect(await inviteTeaser(db, token, NOW)).toStrictEqual({
      coachDisplayName: 'Name c',
      groupName: 'Mano',
    });
  });

  /** Makes a personal invite in the named state; the token, and when to ask. */
  const closedInvites: [string, () => Promise<{ token: string; now: Date }>][] =
    [
      [
        'expired',
        async () => ({ token: (await invite()).token, now: at(WEEK) }),
      ],
      [
        'used',
        async () => {
          const { token } = await invite();
          await accept(token, 'p1');
          return { token, now: NOW };
        },
      ],
      [
        'revoked',
        async () => {
          const { token, inviteId } = await invite();
          await revokeInvite(db, 'c', inviteId, NOW);
          return { token, now: NOW };
        },
      ],
    ];

  it.each(closedInvites)('names no one for a %s invite', async (_, made) => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const { token, now } = await made();
    expect(await inviteTeaser(db, token, now)).toBeUndefined();
  });

  it('names a valid invite until the moment it expires', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { token } = await invite();
    expect(await inviteTeaser(db, token, at(WEEK - 1))).toBeDefined();
    expect(await inviteTeaser(db, token, at(WEEK))).toBeUndefined();
  });

  it('names no one when the coach left Coach mode or is disabled (R-108)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'd', 'd@example.lt');
    const left = await invite('personal', null, 'c');
    const disabled = await invite('personal', null, 'd');
    await client.query(`update accounts set coach_since = null where id = 'c'`);
    await client.query(`update accounts set disabled_at = $1 where id = 'd'`, [
      NOW,
    ]);
    expect(await inviteTeaser(db, left.token, NOW)).toBeUndefined();
    expect(await inviteTeaser(db, disabled.token, NOW)).toBeUndefined();
  });

  it('names no one for an unknown token or the stored hash', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const { hash } = await invite();
    expect(await inviteTeaser(db, 'A'.repeat(43), NOW)).toBeUndefined();
    expect(await inviteTeaser(db, hash, NOW)).toBeUndefined();
  });

  it('refuses a malformed token without a lookup', async () => {
    let result: unknown = 'unset';
    const sent = await countStatements(async () => {
      result = await inviteTeaser(db, 'not-a-token', NOW);
    });
    expect(result).toBeUndefined();
    expect(sent).toBe(0);
  });
});

describe('coachInvites (#329) - SECURITY', () => {
  it("lists only the coach's open invites, newest first, never a token; closed ones stay in the export (R-106)", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'c2', 'coach2@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const old = await invite('personal', null, 'c', at(-WEEK));
    const used = await invite('personal', null, 'c', at(1000));
    const revoked = await invite('group', groupId, 'c', at(2000));
    const open = await invite('group', groupId, 'c', at(3000));
    const older = await invite('personal', null, 'c', at(2800));
    await invite('personal', null, 'c2', at(4000));
    await accept(used.token, 'p1', at(1000));
    await revokeInvite(db, 'c', revoked.inviteId, at(2500));
    const list = await coachInvites(db, 'c', at(5000));
    expect(list).toEqual([
      {
        id: open.inviteId,
        kind: 'group',
        groupId,
        groupName: 'Mano',
        expiresAt: at(3000 + WEEK),
        createdAt: at(3000),
      },
      {
        id: older.inviteId,
        kind: 'personal',
        groupId: null,
        groupName: null,
        expiresAt: at(2800 + WEEK),
        createdAt: at(2800),
      },
    ]);
    const text = JSON.stringify(list);
    for (const made of [old, used, revoked, open, older]) {
      expect(text).not.toContain(made.token);
      expect(text).not.toContain(made.hash);
    }
    expect((await allCoachInvites(db, 'c')).map((i) => i.id)).toEqual([
      old.inviteId,
      used.inviteId,
      revoked.inviteId,
      older.inviteId,
      open.inviteId,
    ]);
  });

  it('leaves out an invite from the moment it expires', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const made = await invite('personal', null, 'c', NOW);
    const ids = async (now: Date) =>
      (await coachInvites(db, 'c', now)).map((i) => i.id);
    expect(await ids(at(WEEK - 1))).toEqual([made.inviteId]);
    expect(await ids(at(WEEK))).toEqual([]);
  });

  it('lists every open invite, however many closed ones there are (R-114)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedInvites('c', 30);
    await seedInvites('c', 30, { revokedAt: T0, createdAt: at(1000) });
    await seedInvites('c', 5, { expiresAt: NOW });
    const list = await coachInvites(db, 'c', NOW);
    expect(list).toHaveLength(30);
    expect(list.every((i) => i.expiresAt > NOW)).toBe(true);
  });
});

describe('openGroupInvite and the group page (R-232) - SECURITY', () => {
  it("gives the newest open invite of the coach's group: its id and expiry only", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const otherGroup = await seedGroup(db, 'c', 'Kita');
    const older = await invite('group', groupId, 'c', at(1000));
    const newest = await invite('group', groupId, 'c', at(2000));
    const personal = await invite('personal', null, 'c', at(3000));
    const elsewhere = await invite('group', otherGroup, 'c', at(4000));
    const open = await openGroupInvite(db, 'c', groupId, at(5000));
    expect(open).toEqual({ id: newest.inviteId, expiresAt: at(2000 + WEEK) });
    const text = JSON.stringify(open);
    for (const made of [older, newest, personal, elsewhere]) {
      expect(text).not.toContain(made.token);
      expect(text).not.toContain(made.hash);
    }
  });

  it('gives the group link, never a newer personal invite naming the group; revoking it leaves the personal one open', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const link = await invite('group', groupId, 'c', at(1000));
    const personal = await invite('personal', groupId, 'c', at(2000));
    expect(await openGroupInvite(db, 'c', groupId, at(3000))).toEqual({
      id: link.inviteId,
      expiresAt: at(1000 + WEEK),
    });
    await revokeInvite(db, 'c', link.inviteId, at(3000));
    expect(await openGroupInvite(db, 'c', groupId, at(3000))).toBeUndefined();
    expect(
      await query('select revoked_at from invites where id = $1', [
        personal.inviteId,
      ]),
    ).toEqual([{ revoked_at: null }]);
  });

  it('has no older link to fall back to once the newest is revoked: it replaced the older one (R-233)', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    await invite('group', groupId, 'c', at(1000));
    const newest = await invite('group', groupId, 'c', at(2000));
    expect(await openGroupInvite(db, 'c', groupId, at(3000))).toEqual({
      id: newest.inviteId,
      expiresAt: at(2000 + WEEK),
    });
    await revokeInvite(db, 'c', newest.inviteId, at(3000));
    expect(await openGroupInvite(db, 'c', groupId, at(3000))).toBeUndefined();
  });

  it('keeps giving the newest group invite after a player accepts it: a group link is never used up', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    await invite('group', groupId, 'c', at(1000));
    const newest = await invite('group', groupId, 'c', at(2000));
    expect((await accept(newest.token, 'p1', at(3000))).ok).toBe(true);
    expect(await openGroupInvite(db, 'c', groupId, at(3000))).toEqual({
      id: newest.inviteId,
      expiresAt: at(2000 + WEEK),
    });
  });

  it('gives none from the moment the invite expires', async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const made = await invite('group', groupId, 'c', NOW);
    expect((await openGroupInvite(db, 'c', groupId, at(WEEK - 1)))?.id).toBe(
      made.inviteId,
    );
    expect(await openGroupInvite(db, 'c', groupId, at(WEEK))).toBeUndefined();
  });

  it("gives none for another coach's group or a malformed id", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedCoach(db, 'c2', 'coach2@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    await invite('group', groupId, 'c', NOW);
    expect(await openGroupInvite(db, 'c2', groupId, NOW)).toBeUndefined();
    expect(await openGroupInvite(db, 'c', 'not-a-uuid', NOW)).toBeUndefined();
  });

  it("carries the group's open invite on the group page, or null", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    const groupId = await seedGroup(db, 'c', 'Mano');
    const page = async () =>
      must(await coachGroupPage(db, 'c', groupId, at(2000))).invite;
    expect(await page()).toBeNull();
    const made = await invite('group', groupId, 'c', at(1000));
    expect(await page()).toEqual({
      id: made.inviteId,
      expiresAt: at(1000 + WEEK),
    });
    await revokeInvite(db, 'c', made.inviteId, at(1500));
    expect(await page()).toBeNull();
  });
});

describe("acceptInvite and the group's assignments", () => {
  it("gives the group's assignments and closes the player's open offer (R-16, lead decision 4)", async () => {
    await seedCoach(db, 'c', 'coach@example.lt');
    await seedPlayer(db, 'p1', 'p1@example.lt');
    await seedLink(db, 'c', 'p1');
    const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
    const rep = await seedRepertoire(db, 'c', T0);
    await seedAssignment(db, {
      coachId: 'c',
      repertoireId: rep,
      target: { groupId },
      now: T0,
    });
    // An offer from an assignment p1 lost earlier.
    await db.insert(forkOffers).values({
      playerId: 'p1',
      repertoireId: rep,
      coachName: 'Name c',
      name: 'Londono sistema',
      side: 'white',
      snapshot: {},
      reason: 'unassigned',
      createdAt: T0,
      expiresAt: at(WEEK),
    });
    const { token } = await invite('group', groupId);
    expect(await accept(token, 'p1')).toEqual({
      ok: true,
      value: { coachId: 'c', groupId },
    });
    expect(await offersOf(db)).toEqual([
      {
        playerId: 'p1',
        repertoireId: rep,
        reason: 'unassigned',
        closedAt: NOW,
      },
    ]);
  });
});
