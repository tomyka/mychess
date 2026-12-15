/**
 * A player's Chess.com link (#436, R-314): the pending code, kept in a
 * short-lived verification row keyed by the account, and the link itself,
 * a provider account with `provider_id` `chesscom`, the username in lower
 * case as its provider account id and as Chess.com writes it for showing.
 * The two unique indexes hold the domain's rules: one MyChess account per
 * Chess.com username, one Chess.com account per player. Every function is
 * scoped to the session account (CLAUDE.md, Q26).
 */
import { randomUUID } from 'node:crypto';
import { ok, refuse, type Result } from '@mychess/chess';
import {
  CHESSCOM_LINK_REFUSALS,
  type ChesscomLinkValue,
  type PendingChesscomCode,
} from '@mychess/domain';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db, Executor } from './client';
import { providerAccounts, verifications } from './schema';

const CHESSCOM = 'chesscom';

/** The verification row's key: one pending code per account. */
export const chesscomCodeIdentifier = (accountId: string): string =>
  `chesscom-link:${accountId}`;

const codeValueSchema = z.object({
  username: z.string().min(1),
  code: z.string().min(1),
});

const codeRowsSchema = z.array(
  z.object({ value: z.string(), expiresAt: z.date() }),
);

const linkRowsSchema = z.array(
  z.object({
    accountId: z.string().min(1),
    username: z.string().nullable(),
    linkedAt: z.date(),
  }),
);

const ownerRowsSchema = z.array(z.object({ owner: z.string() }));

const insertedRowsSchema = z.array(z.object({ id: z.uuid() }));

/** The account's Chess.com link, as Settings shows it. */
export interface ChesscomLink {
  /** The username in lower case: what the import asks Chess.com for. */
  readonly accountId: string;
  /** The username as Chess.com wrote it when the link was made. */
  readonly username: string;
  readonly linkedAt: Date;
}

/** Stores `pending` as the account's one code, replacing any before it. */
export async function saveChesscomCode(
  db: Db,
  accountId: string,
  pending: PendingChesscomCode,
  now: Date,
): Promise<void> {
  const identifier = chesscomCodeIdentifier(accountId);
  await db.transaction(async (tx) => {
    await tx
      .delete(verifications)
      .where(eq(verifications.identifier, identifier));
    await tx.insert(verifications).values({
      id: randomUUID(),
      identifier,
      value: JSON.stringify({ username: pending.username, code: pending.code }),
      expiresAt: pending.expiresAt,
      createdAt: now,
      updatedAt: now,
    });
  });
}

/** The account's pending code, expired or not; null when there is none. */
export async function readChesscomCode(
  db: Executor,
  accountId: string,
): Promise<PendingChesscomCode | null> {
  const [row] = codeRowsSchema.parse(
    await db
      .select({
        value: verifications.value,
        expiresAt: verifications.expiresAt,
      })
      .from(verifications)
      .where(eq(verifications.identifier, chesscomCodeIdentifier(accountId)))
      .limit(1),
  );
  if (row === undefined) return null;
  const value = codeValueSchema.safeParse(jsonOf(row.value));
  return value.success ? { ...value.data, expiresAt: row.expiresAt } : null;
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The account's Chess.com link, or null when none is linked. */
export async function readChesscomLink(
  db: Executor,
  accountId: string,
): Promise<ChesscomLink | null> {
  const [row] = linkRowsSchema.parse(
    await db
      .select({
        accountId: providerAccounts.providerAccountId,
        username: providerAccounts.username,
        linkedAt: providerAccounts.createdAt,
      })
      .from(providerAccounts)
      .where(ofChesscom(accountId))
      .limit(1),
  );
  if (row === undefined) return null;
  return { ...row, username: row.username ?? row.accountId };
}

const ofChesscom = (accountId: string) =>
  and(
    eq(providerAccounts.ownerAccountId, accountId),
    eq(providerAccounts.providerId, CHESSCOM),
  );

interface LinkRefusal {
  readonly reason:
    | typeof CHESSCOM_LINK_REFUSALS.alreadyLinked
    | typeof CHESSCOM_LINK_REFUSALS.linkedElsewhere;
}

/**
 * Links `link` to the account and drops its pending code, in one
 * transaction. The unique indexes decide a race: a Chess.com account
 * another player linked is `chesscom.linkedElsewhere`; an account that
 * already has a Chess.com link is `chesscom.alreadyLinked`, and either
 * refusal writes nothing.
 */
export async function linkChesscom(
  db: Db,
  accountId: string,
  link: ChesscomLinkValue,
  now: Date,
): Promise<Result<undefined, LinkRefusal>> {
  return db.transaction(async (tx) => {
    const inserted = insertedRowsSchema.parse(
      await tx
        .insert(providerAccounts)
        .values({
          id: randomUUID(),
          providerId: CHESSCOM,
          providerAccountId: link.accountId,
          ownerAccountId: accountId,
          username: link.username,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: providerAccounts.id }),
    );
    if (inserted.length === 0) {
      return refuse(await whyNotLinked(tx, accountId, link));
    }
    await tx
      .delete(verifications)
      .where(eq(verifications.identifier, chesscomCodeIdentifier(accountId)));
    return ok();
  });
}

/** Why the insert found a row in its way: another player's, or the account's own. */
async function whyNotLinked(
  db: Executor,
  accountId: string,
  link: ChesscomLinkValue,
): Promise<LinkRefusal['reason']> {
  const [row] = ownerRowsSchema.parse(
    await db
      .select({ owner: providerAccounts.ownerAccountId })
      .from(providerAccounts)
      .where(
        and(
          eq(providerAccounts.providerId, CHESSCOM),
          eq(providerAccounts.providerAccountId, link.accountId),
        ),
      )
      .limit(1),
  );
  return row === undefined || row.owner === accountId
    ? CHESSCOM_LINK_REFUSALS.alreadyLinked
    : CHESSCOM_LINK_REFUSALS.linkedElsewhere;
}

/** Removes the account's Chess.com link, if any; its games stay. */
export async function unlinkChesscom(
  db: Executor,
  accountId: string,
): Promise<void> {
  await db.delete(providerAccounts).where(ofChesscom(accountId));
}
