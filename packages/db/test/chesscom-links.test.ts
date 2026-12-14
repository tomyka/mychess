import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { exportAccount } from '../src';
import {
  linkChesscom,
  readChesscomCode,
  readChesscomLink,
  saveChesscomCode,
  unlinkChesscom,
} from '../src/chesscom-links';
import { providerAccounts, verifications } from '../src/schema';
import { deleteAccount, useTestDatabase } from '../src/testing';
import { seedAccount } from './support/accounts';

const { db } = useTestDatabase();

const NOW = new Date('2026-12-14T10:00:00Z');
const LATER = new Date('2026-12-14T10:05:00Z');
const EXPIRES = new Date('2026-12-14T10:30:00Z');

const pending = (username: string, code = 'mychess-ab3cd5ef') => ({
  username,
  code,
  expiresAt: EXPIRES,
});

const link = (username: string) => ({
  accountId: username.toLowerCase(),
  username,
});

function chesscomRows(): Promise<unknown[]> {
  return db
    .select({
      account_id: providerAccounts.ownerAccountId,
      provider_account_id: providerAccounts.providerAccountId,
      username: providerAccounts.username,
    })
    .from(providerAccounts)
    .where(eq(providerAccounts.providerId, 'chesscom'))
    .orderBy(providerAccounts.ownerAccountId);
}

describe('the pending Chess.com code (#436)', () => {
  it('reads back the code saved for the account, and none for another', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await saveChesscomCode(db, 'a1', pending('Ruta_P'), NOW);
    expect(await readChesscomCode(db, 'a1')).toEqual(pending('Ruta_P'));
    expect(await readChesscomCode(db, 'a2')).toBeNull();
  });

  it('keeps one code per account: a new one replaces the old', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await saveChesscomCode(db, 'a1', pending('Ruta_P'), NOW);
    await saveChesscomCode(db, 'a1', pending('Other', 'mychess-zzzzzzzz'), NOW);
    expect(await readChesscomCode(db, 'a1')).toEqual(
      pending('Other', 'mychess-zzzzzzzz'),
    );
    const rows = await db.select().from(verifications);
    expect(
      rows.filter((r) => r.identifier.startsWith('chesscom')),
    ).toHaveLength(1);
  });

  it('reads a row that is not a code as none', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await db.insert(verifications).values({
      id: 'v-bad',
      identifier: 'chesscom-link:a1',
      value: 'not json',
      expiresAt: EXPIRES,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(await readChesscomCode(db, 'a1')).toBeNull();
  });
});

describe('linkChesscom (R-314)', () => {
  it('links the account with the username in lower case and as written, and drops the code', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await saveChesscomCode(db, 'a1', pending('Ruta_P'), NOW);
    expect(await linkChesscom(db, 'a1', link('Ruta_P'), LATER)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await readChesscomLink(db, 'a1')).toEqual({
      accountId: 'ruta_p',
      username: 'Ruta_P',
      linkedAt: LATER,
    });
    expect(await readChesscomCode(db, 'a1')).toBeNull();
  });

  it('refuses a Chess.com account another player linked, whatever the case, and writes nothing', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), NOW);
    await saveChesscomCode(db, 'a2', pending('RUTA_P'), NOW);
    expect(await linkChesscom(db, 'a2', link('RUTA_P'), LATER)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.linkedElsewhere' },
    });
    expect(await readChesscomLink(db, 'a2')).toBeNull();
    expect(await readChesscomCode(db, 'a2')).not.toBeNull();
  });

  it('refuses a second Chess.com account for the same player', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), NOW);
    expect(await linkChesscom(db, 'a1', link('Other'), LATER)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.alreadyLinked' },
    });
    expect(await linkChesscom(db, 'a1', link('ruta_p'), LATER)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.alreadyLinked' },
    });
    expect(await chesscomRows()).toEqual([
      { account_id: 'a1', provider_account_id: 'ruta_p', username: 'Ruta_P' },
    ]);
  });

  it('leaves the Lichess link of the same name alone', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    // seedAccount links Lichess `lichess-a1`; a Chess.com user of that name is another identity.
    expect((await linkChesscom(db, 'a2', link('lichess-a1'), NOW)).ok).toBe(
      true,
    );
  });

  it('reads a link without a stored username by its id', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await db.insert(providerAccounts).values({
      id: 'p-chesscom',
      providerId: 'chesscom',
      providerAccountId: 'ruta_p',
      ownerAccountId: 'a1',
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(await readChesscomLink(db, 'a1')).toMatchObject({
      username: 'ruta_p',
    });
  });
});

describe('unlinkChesscom', () => {
  it("removes the account's link only, so the username may be linked again", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), NOW);
    await linkChesscom(db, 'a2', link('Jonas'), NOW);
    await unlinkChesscom(db, 'a1');
    expect(await readChesscomLink(db, 'a1')).toBeNull();
    expect(await readChesscomLink(db, 'a2')).not.toBeNull();
    expect((await linkChesscom(db, 'a2', link('x'), NOW)).ok).toBe(false);
    await unlinkChesscom(db, 'a2');
    expect((await linkChesscom(db, 'a2', link('Ruta_P'), LATER)).ok).toBe(true);
  });

  it('keeps the Lichess link', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), NOW);
    await unlinkChesscom(db, 'a1');
    const rows = await db.select().from(providerAccounts);
    expect(rows.map((r) => r.providerId)).toEqual(['lichess']);
  });
});

describe('the Chess.com link and the account', () => {
  it('is in the export with its username', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), LATER);
    const data = await exportAccount(db, 'a1', LATER);
    expect(data?.linkedProviders).toContainEqual({
      provider: 'chesscom',
      username: 'Ruta_P',
      linkedAt: LATER.toISOString(),
    });
  });

  it('goes with the account, the pending code too', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await seedAccount(db, 'a2', 'jonas@example.lt');
    await linkChesscom(db, 'a1', link('Ruta_P'), NOW);
    await saveChesscomCode(db, 'a1', pending('Ruta_P'), NOW);
    await saveChesscomCode(db, 'a2', pending('Jonas'), NOW);
    await deleteAccount(db, 'a1');
    expect(await chesscomRows()).toEqual([]);
    expect(await readChesscomCode(db, 'a1')).toBeNull();
    expect(await readChesscomCode(db, 'a2')).not.toBeNull();
  });
});
