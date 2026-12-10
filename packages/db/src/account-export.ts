import {
  accountSchema,
  inviteState,
  type Entitlement,
  type GameResult,
  type GameSource,
  type InviteKind,
  type InviteState,
} from '@mychess/domain';
import { exportPgn, type VariationTitles, type Side } from '@mychess/chess';
import { and, asc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { accountColumns } from './accounts';
import { iso, notedMove } from './export-values';
import { forkCoachNotesOf } from './assignments/fork';
import { gameSyncRows } from './game-sync';
import { exportedGameRows } from './imported-games';
import { openForkOffers } from './assignments/offers';
import { playerAssignments } from './assignments/player-list';
import type { Executor } from './client';
import { playerCoaches } from './coaching';
import { coachGroups } from './groups';
import { allCoachInvites } from './invites';
import { loadRepertoires } from './repertoires/repository';
import { notesWrittenBy } from './coach-notes';
import { sharesOfOwner } from './shares';
import {
  accounts,
  personalNotes,
  providerAccounts,
  repertoires,
  sessions,
} from './schema';
import { exportedTraining, type TrainingExport } from './training/export';

/** The account's coaching data (R-106); never a token, its hash or an id. */
export interface CoachingExport {
  /** As a player: the coaches linked to, with the account's groups of each. */
  readonly coaches: readonly {
    readonly displayName: string;
    readonly linkedAt: string;
    readonly groups: readonly string[];
  }[];
  /** As a coach: the account's groups, by name. */
  readonly groups: readonly {
    readonly name: string;
    readonly createdAt: string;
  }[];
  /** As a coach: every invite the account made, oldest first. */
  readonly invites: readonly {
    readonly kind: InviteKind;
    readonly groupName: string | null;
    readonly state: InviteState;
    readonly createdAt: string;
    readonly expiresAt: string;
    readonly revokedAt: string | null;
    readonly usedAt: string | null;
  }[];
  /** As a player: the account's repertoires shared, with each coach's name. */
  readonly shares: readonly {
    readonly repertoire: string;
    readonly coach: string;
    readonly sharedAt: string;
  }[];
  /** As a coach: the notes the account wrote, oldest first, by move. */
  readonly coachNotes: readonly {
    /** As in personalNotes: the FEN the move is played from, or the raw key. */
    readonly position: string;
    readonly san: string;
    readonly text: string;
    readonly createdAt: string;
    readonly updatedAt: string;
  }[];
  /** As a player: the repertoires assigned live, by name (R-139). */
  readonly assignments: readonly {
    readonly repertoire: string;
    readonly coach: string;
    /** The effective deadline (R-134), `YYYY-MM-DD`, or null. */
    readonly deadline: string | null;
    readonly paused: boolean;
  }[];
  /** As a player: the fork offers open at the export, newest first (R-139). */
  readonly forkOffers: readonly {
    readonly repertoire: string;
    readonly coach: string;
    readonly expiresAt: string;
  }[];
}

export interface AccountExport {
  readonly account: {
    readonly email: string;
    readonly displayName: string;
    readonly image: string | null;
    readonly entitlement: Entitlement;
    /** ISO time, or null before onboarding. */
    readonly onboardedAt: string | null;
    /** ISO time Coach mode was switched on, or null while it is off. */
    readonly coachSince: string | null;
    readonly createdAt: string;
  };
  readonly linkedProviders: readonly {
    readonly provider: string;
    readonly linkedAt: string;
  }[];
  /** The account's active sessions, oldest first (R-89); never a token. */
  readonly sessions: readonly {
    readonly ipAddress: string | null;
    readonly userAgent: string | null;
    readonly createdAt: string;
    readonly expiresAt: string;
  }[];
  readonly coaching: CoachingExport;
  /** The account's repertoires, each as PGN (R-40), oldest first. */
  readonly repertoires: readonly {
    readonly name: string;
    readonly side: Side;
    readonly createdAt: string;
    readonly pgn: string;
  }[];
  /** The account's personal notes (R-21), by repertoire name and move. */
  readonly personalNotes: readonly {
    readonly repertoire: string;
    /**
     * The position the move is played from, as a FEN (fenOf); for a
     * malformed stored key, the key as stored.
     */
    readonly position: string;
    /** The move's SAN; '' for a malformed stored key. */
    readonly san: string;
    readonly text: string;
    readonly updatedAt: string;
  }[];
  /**
   * The read-only coach notes kept in the account's forks (R-141), by fork
   * name and move, as coachNotes are (R-126).
   */
  readonly forkCoachNotes: readonly {
    readonly repertoire: string;
    readonly position: string;
    readonly san: string;
    readonly text: string;
    readonly coach: string;
  }[];
  readonly training: TrainingExport;
  /** The account's own games (#434), oldest first; never an id or a hash. */
  readonly games: readonly {
    readonly source: GameSource;
    readonly white: string;
    readonly black: string;
    readonly result: GameResult;
    /** `YYYY-MM-DD`, or null. */
    readonly playedOn: string | null;
    readonly event: string;
    readonly opening: string | null;
    readonly side: Side;
    readonly pgn: string;
    readonly addedAt: string;
    /**
     * Its saved analysis (R-291): the engine, its budget and parts, and one
     * `{ score, best }` per position; labels and accuracy are derived, so
     * not exported. Null for a game not analysed.
     */
    readonly analysis: {
      readonly engine: string;
      readonly nodes: number;
      readonly parts: number;
      readonly analysedAt: string;
      readonly evaluations: unknown;
    } | null;
  }[];
  /**
   * Where the account's game imports stopped (#435), by source, and when
   * the last sync ran (#484); no ids.
   */
  readonly gameSync: readonly {
    readonly source: GameSource;
    readonly lastGameAt: string | null;
    readonly syncedAt: string | null;
  }[];
}

export interface AccountExportOptions {
  /**
   * How a variation's PGN game is titled, given its repertoire (names are
   * derived from it, R-216): its English display name, the one language
   * (R-217). The default is the name source itself.
   */
  readonly variationTitle?: VariationTitles;
}

const exportRowSchema = accountSchema.extend({
  image: z.string().nullable(),
});

const linkRowsSchema = z.array(
  z.object({ provider: z.string().min(1), linkedAt: z.date() }),
);

const sessionRowsSchema = z.array(
  z.object({
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
    createdAt: z.date(),
    expiresAt: z.date(),
  }),
);

/** The sessions of `id` that have not expired at `now`, oldest first. */
async function activeSessions(
  db: Executor,
  id: string,
  now: Date,
): Promise<AccountExport['sessions']> {
  const rows = sessionRowsSchema.parse(
    await db
      .select({
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(eq(sessions.accountId, id), gt(sessions.expiresAt, now)))
      .orderBy(sessions.createdAt, sessions.id),
  );
  return rows.map((row) => ({
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));
}

/** The account's shares as a player and notes as a coach (R-106). */
async function sharing(
  db: Executor,
  id: string,
): Promise<Pick<CoachingExport, 'shares' | 'coachNotes'>> {
  const shares = await sharesOfOwner(db, id);
  const notes = await notesWrittenBy(db, id);
  return {
    shares: shares.map((share) => ({
      repertoire: share.repertoire,
      coach: share.coach,
      sharedAt: share.sharedAt.toISOString(),
    })),
    coachNotes: notes.map((note) => ({
      ...notedMove(note.moveKey),
      text: note.text,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
    })),
  };
}

/** The account's assignments and fork offers as a player at `now` (R-139). */
async function assigned(
  db: Executor,
  id: string,
  now: Date,
): Promise<Pick<CoachingExport, 'assignments' | 'forkOffers'>> {
  const live = await playerAssignments(db, id, now);
  const offers = await openForkOffers(db, id, now);
  return {
    assignments: live.map((assignment) => ({
      repertoire: assignment.name,
      coach: assignment.coachName,
      deadline: assignment.deadline,
      paused: assignment.paused,
    })),
    forkOffers: offers.map((offer) => ({
      repertoire: offer.name,
      coach: offer.coachName,
      expiresAt: offer.expiresAt.toISOString(),
    })),
  };
}

/** The account's coaching data at `now` (R-106, R-139). */
async function coaching(
  db: Executor,
  id: string,
  now: Date,
): Promise<CoachingExport> {
  const coaches = await playerCoaches(db, id);
  const groups = await coachGroups(db, id);
  const invites = await allCoachInvites(db, id);
  return {
    ...(await sharing(db, id)),
    ...(await assigned(db, id, now)),
    coaches: coaches.map((coach) => ({
      displayName: coach.displayName,
      linkedAt: coach.linkedAt.toISOString(),
      groups: coach.groups.map((group) => group.name),
    })),
    groups: groups.map((group) => ({
      name: group.name,
      createdAt: group.createdAt.toISOString(),
    })),
    invites: invites.map((invite) => ({
      kind: invite.kind,
      groupName: invite.groupName,
      state: inviteState(invite, now),
      createdAt: invite.createdAt.toISOString(),
      expiresAt: invite.expiresAt.toISOString(),
      revokedAt: iso(invite.revokedAt),
      usedAt: iso(invite.usedAt),
    })),
  };
}

/** The account's own repertoires, oldest first, each as PGN (R-40). */
async function exportedRepertoires(
  db: Executor,
  id: string,
  options: AccountExportOptions,
): Promise<AccountExport['repertoires']> {
  const pgnOptions =
    options.variationTitle === undefined
      ? {}
      : { title: options.variationTitle };
  return (await loadRepertoires(db, id)).map(({ repertoire, graph }) => ({
    name: repertoire.name,
    side: repertoire.side,
    createdAt: repertoire.createdAt.toISOString(),
    pgn: exportPgn(graph, pgnOptions),
  }));
}

const noteRowsSchema = z.array(
  z.object({
    repertoire: z.string(),
    moveKey: z.string(),
    text: z.string(),
    updatedAt: z.date(),
  }),
);

/** The account's personal notes, by repertoire (oldest first), then move key. */
async function exportedNotes(
  db: Executor,
  id: string,
): Promise<AccountExport['personalNotes']> {
  const rows = noteRowsSchema.parse(
    await db
      .select({
        repertoire: repertoires.name,
        moveKey: personalNotes.moveKey,
        text: personalNotes.text,
        updatedAt: personalNotes.updatedAt,
      })
      .from(personalNotes)
      .innerJoin(repertoires, eq(repertoires.id, personalNotes.repertoireId))
      .where(eq(personalNotes.playerAccountId, id))
      .orderBy(
        asc(repertoires.createdAt),
        asc(repertoires.id),
        asc(personalNotes.moveKey),
      ),
  );
  return rows.map((row) => ({
    repertoire: row.repertoire,
    ...notedMove(row.moveKey),
    text: row.text,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** The coach notes of the account's own forks (R-141), never their ids. */
async function exportedForkNotes(
  db: Executor,
  id: string,
): Promise<AccountExport['forkCoachNotes']> {
  return (await forkCoachNotesOf(db, id)).map((note) => ({
    repertoire: note.repertoire,
    ...notedMove(note.moveKey),
    text: note.text,
    coach: note.coachName,
  }));
}

/** The account's own games (#434) with their saved analyses (R-291), oldest added first. */
async function exportedGames(
  db: Executor,
  id: string,
): Promise<AccountExport['games']> {
  return (await exportedGameRows(db, id)).map(
    ({ createdAt, analysis, ...game }) => ({
      ...game,
      addedAt: createdAt.toISOString(),
      analysis:
        analysis === null
          ? null
          : {
              engine: analysis.engine,
              nodes: analysis.nodes,
              parts: analysis.parts,
              analysedAt: analysis.analysedAt.toISOString(),
              evaluations: analysis.evaluations,
            },
    }),
  );
}

/** Where the account's game imports stopped (#435), by source. */
async function exportedGameSync(
  db: Executor,
  id: string,
): Promise<AccountExport['gameSync']> {
  return (await gameSyncRows(db, id)).map(
    ({ source, lastGameAt, syncedAt }) => ({
      source,
      lastGameAt: lastGameAt?.toISOString() ?? null,
      syncedAt: syncedAt?.toISOString() ?? null,
    }),
  );
}

/**
 * The requester's own data (R-40, security item 9), with the sessions
 * active at `now` (R-89), the coaching data (R-106, R-139), the
 * repertoires as PGN, the personal notes (R-21) and the coach notes of
 * their forks (R-141) and their training (S6) with its variation learning
 * (R-276), variations titled as the PGN titles them; never tokens.
 */
export async function exportAccount(
  db: Executor,
  id: string,
  now: Date,
  options: AccountExportOptions = {},
): Promise<AccountExport | undefined> {
  const [row] = await db
    .select({ ...accountColumns, image: accounts.image })
    .from(accounts)
    .where(eq(accounts.id, id))
    .limit(1);
  if (row === undefined) return undefined;
  const account = exportRowSchema.parse(row);
  const links = linkRowsSchema.parse(
    await db
      .select({
        provider: providerAccounts.providerId,
        linkedAt: providerAccounts.createdAt,
      })
      .from(providerAccounts)
      .where(eq(providerAccounts.ownerAccountId, id))
      .orderBy(providerAccounts.createdAt, providerAccounts.id),
  );
  return {
    account: {
      email: account.email,
      displayName: account.displayName,
      image: account.image,
      entitlement: account.entitlement,
      onboardedAt: iso(account.onboardedAt),
      coachSince: iso(account.coachSince),
      createdAt: account.createdAt.toISOString(),
    },
    linkedProviders: links.map((link) => ({
      provider: link.provider,
      linkedAt: link.linkedAt.toISOString(),
    })),
    sessions: await activeSessions(db, id, now),
    coaching: await coaching(db, id, now),
    repertoires: await exportedRepertoires(db, id, options),
    personalNotes: await exportedNotes(db, id),
    forkCoachNotes: await exportedForkNotes(db, id),
    training: await exportedTraining(db, id, options.variationTitle),
    games: await exportedGames(db, id),
    gameSync: await exportedGameSync(db, id),
  };
}
