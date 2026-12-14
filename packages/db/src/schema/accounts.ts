// Accounts and sign-in. Better Auth's tables carry our names (apps/web
// src/server/auth/options.ts maps them): its "user" is our Account and its "account"
// is a provider link.
import { VARIATIONS_PER_DAY, DEFAULT_VARIATIONS_PER_DAY } from '@mychess/chess';
import { DEFAULT_ENTITLEMENT, ENTITLEMENTS } from '@mychess/domain';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { at, between, oneOf } from '../schema-columns';

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    /** The canonical email (domain canonicalEmail); one account each. */
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    displayName: text('display_name').notNull(),
    image: text('image'),
    entitlement: text('entitlement', { enum: ENTITLEMENTS })
      .notNull()
      .default(DEFAULT_ENTITLEMENT),
    admin: boolean('admin').notNull().default(false),
    disabledAt: at('disabled_at'),
    onboardedAt: at('onboarded_at'),
    /** When Coach mode was switched on (R-11); null while it is off. */
    coachSince: at('coach_since'),
    /**
     * R-300, R-205, R-269: the daily review budget (10-100; the column
     * keeps its old name, session_size), arrows when learning new moves,
     * and variations a day (0-5). R-303: a break every so many Reviews
     * (5-50). R-302: new variations held above so many Reviews waiting
     * (10-500; null is off). The pace is derived from these, not stored.
     */
    reviewBudget: integer('session_size').notNull().default(20),
    breakEvery: integer('break_every').notNull().default(10),
    learningHold: integer('learning_hold').default(40),
    variationsPerDay: integer('variations_per_day')
      .notNull()
      .default(DEFAULT_VARIATIONS_PER_DAY),
    learnArrows: boolean('learn_arrows').notNull().default(true),
    /**
     * R-307: when the player last accepted or set aside a suggested pace, or
     * changed their numbers; a week's suggestion waits a week from then.
     */
    paceHintAt: at('pace_hint_at'),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    // A backstop for canonicalEmail: already NFKC-folded, trimmed and lower
    // case, and printable ASCII only, so no lookalike letter gets through.
    check(
      'accounts_email_canonical',
      sql`${t.email} = lower(btrim(normalize(${t.email}, NFKC))) and ${t.email} ~ '^[\\x21-\\x7e]+$'`,
    ),
    check('accounts_entitlement_check', oneOf(t.entitlement, ENTITLEMENTS)),
    check('accounts_session_size_check', between(t.reviewBudget, 10, 100)),
    check('accounts_break_every_check', between(t.breakEvery, 5, 50)),
    check(
      'accounts_learning_hold_check',
      sql`${t.learningHold} is null or ${t.learningHold} between 10 and 500`,
    ),
    check(
      'accounts_variations_per_day_check',
      between(
        t.variationsPerDay,
        VARIATIONS_PER_DAY.min,
        VARIATIONS_PER_DAY.max,
      ),
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    expiresAt: at('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [index('sessions_account_id_idx').on(t.accountId)],
);

export const providerAccounts = pgTable(
  'provider_accounts',
  {
    id: text('id').primaryKey(),
    /** The provider's id for the person (Google sub, Lichess username id). */
    providerAccountId: text('provider_account_id').notNull(),
    providerId: text('provider_id').notNull(),
    ownerAccountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    /**
     * The username as the provider writes it, for showing: a Chess.com
     * link's (#436), whose provider account id is the username in lower
     * case. Null for the OAuth links Better Auth writes.
     */
    username: text('username'),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    // One MyChess account per provider identity: one per Chess.com
    // username too (R-314).
    uniqueIndex('provider_accounts_provider_idx').on(
      t.providerId,
      t.providerAccountId,
    ),
    index('provider_accounts_account_id_idx').on(t.ownerAccountId),
    // A player links at most one Chess.com account (R-314).
    uniqueIndex('provider_accounts_one_chesscom_idx')
      .on(t.ownerAccountId)
      .where(sql`${t.providerId} = 'chesscom'`),
  ],
);

/** Magic-link tokens and OAuth state; short-lived, keyed by `identifier`. */
export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);
