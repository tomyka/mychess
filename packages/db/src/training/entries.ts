/**
 * The repertoires a player trains, with what the learn order needs (R-145;
 * S6 decision 7): their own and those they have live by assignment, read
 * through the same access rules as trainingRepertoires (trainingSources).
 */
import type { Side, TrainingRepertoire } from '@mychess/chess';
import {
  assignmentDeadline,
  isTrainingPaused,
  learnOrder,
  type AssignmentFacts,
  type TrainingEntry,
} from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { assignments } from '../assignment-schema';
import { REPEATABLE_READ, type Executor } from '../client';
import { namesOf } from '../assignments/names';
import {
  trainingRows,
  trainingSources,
  type TrainingSources,
} from '../assignments/player-training';

const assignedRowsSchema = z.array(z.object({ repertoireId: z.uuid() }));

/**
 * The repertoires `accountId` assigned, as a coach, to at least one player
 * or group (R-230), in one statement. Unassigning deletes the row, so one
 * unassigned from everyone is not here.
 */
export async function assignedByMe(
  db: Executor,
  accountId: string,
): Promise<Set<string>> {
  const rows = assignedRowsSchema.parse(
    await db
      .selectDistinct({ repertoireId: assignments.repertoireId })
      .from(assignments)
      .where(eq(assignments.coachId, accountId)),
  );
  return new Set(rows.map((row) => row.repertoireId));
}

/**
 * The coach's name, read in the same snapshot as the repertoire: an
 * account row cannot go while a repertoire it owns is held, so a missing
 * one is a programmer error.
 */
function coachOf(names: ReadonlyMap<string, string>, ownerId: string): string {
  const name = names.get(ownerId);
  if (name === undefined) throw new Error('trainingEntries: no coach account');
  return name;
}

interface EntryFields extends Omit<TrainingEntry, 'kind'> {
  readonly repertoire: TrainingRepertoire;
  readonly name: string;
  readonly side: Side;
}

/**
 * One repertoire the player trains, as home and the training page list it.
 * An assigned one names its coach, its owner's display name (#338), so a
 * drill names the coach of a move's comment (R-102); one's own names none.
 */
export type TrainingRepertoireEntry =
  | (EntryFields & { readonly kind: 'own'; readonly coachName: null })
  | (EntryFields & { readonly kind: 'assigned'; readonly coachName: string });

type OwnPlace = TrainingEntry & { readonly kind: 'own' };
type AssignedPlace = TrainingEntry & { readonly kind: 'assigned' };

/** Where an own repertoire stands in the learn order: own ones go oldest first. */
const ownPlace = (position: number): OwnPlace => ({
  kind: 'own',
  deadline: null,
  position,
});

/** Where an assigned repertoire stands: by its deadline, after the own ones' places. */
const assignedPlace = (
  assignment: AssignmentFacts,
  position: number,
): AssignedPlace => ({
  kind: 'assigned',
  deadline: assignmentDeadline(assignment),
  position,
});

/** One repertoire the player trains, as Settings lists it: no graph (R-238). */
export interface TrainedRepertoireRow extends TrainingEntry {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** True for a paused assignment (R-46), which is listed all the same. */
  readonly paused: boolean;
}

/**
 * Every repertoire the player trains, own and assigned, paused ones too,
 * in learnOrder (R-145), as trainingEntries lists them but without their
 * graphs or coaches. Package-internal.
 */
export function trainedRepertoireRows(
  db: Executor,
  playerId: string,
): Promise<TrainedRepertoireRow[]> {
  return db.transaction(async (tx) => {
    const { own, assigned } = await trainingRows(tx, playerId);
    const ownRows = own.map((repertoire, position): TrainedRepertoireRow => ({
      ...ownPlace(position),
      id: repertoire.id,
      name: repertoire.name,
      side: repertoire.side,
      paused: false,
    }));
    const assignedRows = assigned.map(
      ({ assignment, repertoire }, index): TrainedRepertoireRow => ({
        ...assignedPlace(assignment, own.length + index),
        id: repertoire.id,
        name: repertoire.name,
        side: repertoire.side,
        paused: isTrainingPaused(assignment.pausedAt),
      }),
    );
    return learnOrder([...ownRows, ...assignedRows]);
  }, REPEATABLE_READ);
}

/**
 * trainingRepertoires with names, kind and deadline, in learnOrder (R-145):
 * deadline assignments earliest first, other assignments, own repertoires.
 * An assignment's deadline is assignmentDeadline, as in S5.
 */
export function trainingEntries(
  db: Executor,
  playerId: string,
): Promise<TrainingRepertoireEntry[]> {
  return db.transaction(
    async (tx) => entriesOf(tx, await trainingSources(tx, playerId)),
    REPEATABLE_READ,
  );
}

/**
 * trainingEntries of `sources`, what the player trains as trainingSources
 * loaded it: reads only the coaches' names. Package-internal; run it in the
 * caller's REPEATABLE_READ transaction.
 */
export async function entriesOf(
  tx: Executor,
  { own, assigned }: TrainingSources,
): Promise<TrainingRepertoireEntry[]> {
  const coaches = await namesOf(
    tx,
    assigned.map(({ loaded }) => loaded.repertoire.ownerId),
  );
  const ownEntries = own.map(
    ({ repertoire, graph }, position): TrainingRepertoireEntry => ({
      ...ownPlace(position),
      repertoire: { id: repertoire.id, graph, paused: false },
      name: repertoire.name,
      side: repertoire.side,
      coachName: null,
    }),
  );
  const assignedEntries = assigned.map(
    ({ assignment, loaded }, index): TrainingRepertoireEntry => ({
      ...assignedPlace(assignment, own.length + index),
      repertoire: {
        id: assignment.repertoireId,
        graph: loaded.graph,
        paused: isTrainingPaused(assignment.pausedAt),
      },
      name: loaded.repertoire.name,
      side: loaded.repertoire.side,
      coachName: coachOf(coaches, loaded.repertoire.ownerId),
    }),
  );
  return learnOrder([...ownEntries, ...assignedEntries]);
}
