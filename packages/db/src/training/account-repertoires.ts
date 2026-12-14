/**
 * Every repertoire an account has, for its cards on My repertoires and
 * Today (R-241 to R-252, #413): its own, teaching material included, and
 * those it has live by assignment, each with its listing facts and graph,
 * read in one repeatable-read snapshot with its all-repertoire training
 * snapshot, so the cards and Today never disagree. Every statement filters
 * by the account, through the `own` and `assigned` repertoire scopes.
 */
import type { RepertoireGraph, Side, TrainingRepertoire } from '@mychess/chess';
import { REPEATABLE_READ, type Executor } from '../client';
import { coachAssigneeCounts } from '../assignments/coach';
import {
  assignmentItems,
  type PlayerAssignment,
} from '../assignments/player-list';
import {
  trainingSources,
  type OwnLoaded,
} from '../assignments/player-training';
import type { LiveAssignment } from '../assignments/player-live';
import type { LoadedRepertoire } from '../repertoires/repository';
import { entriesOf } from './entries';
import { snapshotOf, untaughtEntries, type TrainingSnapshot } from './snapshot';

/** What every card says of a repertoire. */
interface AccountRepertoireBase {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  readonly variations: number;
  readonly moves: number;
  readonly graph: RepertoireGraph;
}

/** One of the account's own repertoires. */
export interface OwnAccountRepertoire extends AccountRepertoireBase {
  readonly kind: 'own';
  readonly updatedAt: Date;
  /** The coach a fork came from (#328); null when it is no fork. */
  readonly forkCoachName: string | null;
  /**
   * The players teaching material reaches, those who forked it included
   * (R-225, R-252); 0 for a repertoire the account trains.
   */
  readonly assignedTo: number;
}

/** A repertoire the account has live by assignment (R-16, R-128). */
export interface AssignedAccountRepertoire extends AccountRepertoireBase {
  readonly kind: 'assigned';
  readonly coachName: string;
  /** effectiveDeadline: `YYYY-MM-DD` or null (R-16, R-134). */
  readonly deadline: PlayerAssignment['deadline'];
  /** What the player sees on it (R-51, R-46, R-133). */
  readonly badges: PlayerAssignment['badges'];
}

export type AccountRepertoire =
  OwnAccountRepertoire | AssignedAccountRepertoire;

export interface AccountRepertoires {
  /** trainingSnapshot of every repertoire: teaching material is its `others`. */
  readonly snapshot: TrainingSnapshot;
  /** Every repertoire the account has: its own oldest first, then its assignments. */
  readonly repertoires: readonly AccountRepertoire[];
  /**
   * What the account trains, as trainingEntries reads it (teaching
   * material and paused assignments too), for recheckGames (#499).
   */
  readonly trained: readonly TrainingRepertoire[];
}

/** The facts every card takes from a loaded repertoire. */
const baseOf = ({
  repertoire,
  graph,
}: LoadedRepertoire): AccountRepertoireBase => ({
  id: repertoire.id,
  name: repertoire.name,
  side: repertoire.side,
  variations: graph.variations.length,
  moves: graph.moves.length,
  graph,
});

/**
 * The account's own repertoires: a fork with its coach, teaching material
 * (`taught`, the snapshot's others) with its assignee count, read only
 * when the account has any.
 */
async function ownOf(
  tx: Executor,
  accountId: string,
  own: readonly OwnLoaded[],
  taught: ReadonlySet<string>,
): Promise<OwnAccountRepertoire[]> {
  const counts =
    taught.size === 0
      ? new Map<string, number>()
      : await coachAssigneeCounts(tx, accountId);
  return own.map((loaded) => {
    const { id, updatedAt } = loaded.repertoire;
    return {
      ...baseOf(loaded),
      kind: 'own',
      updatedAt,
      forkCoachName: loaded.forkCoachName,
      assignedTo: taught.has(id) ? (counts.get(id) ?? 0) : 0,
    };
  });
}

/**
 * The account's live assignments with their coach, deadline and badges.
 * `snapshot.tracked` holds a key of every Review among the player moves of
 * all the account trains, the live assignments included, which is all an
 * assignment's status reads (allTracked), so no second tracked read.
 */
async function assignedOf(
  tx: Executor,
  live: readonly LiveAssignment[],
  { tracked }: TrainingSnapshot,
  now: Date,
): Promise<AssignedAccountRepertoire[]> {
  const itemFor = await assignmentItems(tx, live, { tracked, now });
  return live.map((entry) => {
    const { coachName, deadline, badges } = itemFor(entry);
    return {
      ...baseOf(entry.loaded),
      kind: 'assigned',
      coachName,
      deadline,
      badges,
    };
  });
}

/**
 * Every repertoire `accountId` has and its all-repertoire training
 * snapshot at `now`, in one REPEATABLE_READ transaction.
 */
export function accountRepertoires(
  db: Executor,
  accountId: string,
  now: Date,
): Promise<AccountRepertoires> {
  return db.transaction(async (tx) => {
    const sources = await trainingSources(tx, accountId);
    const all = await entriesOf(tx, sources);
    const entries = await untaughtEntries(tx, accountId, all);
    const snapshot = await snapshotOf(tx, accountId, { all, entries }, now);
    const taught = new Set(snapshot.others.map((other) => other.id));
    return {
      snapshot,
      repertoires: [
        ...(await ownOf(tx, accountId, sources.own, taught)),
        ...(await assignedOf(tx, sources.assigned, snapshot, now)),
      ],
      trained: all.map((entry) => entry.repertoire),
    };
  }, REPEATABLE_READ);
}
