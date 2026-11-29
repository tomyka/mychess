/**
 * What a player trains (S6's seam, lead decision 9): their own repertoires
 * and those they have live by assignment, read through the `own` scope and
 * the shared player-live reads.
 */
import type { TrainingRepertoire } from '@mychess/chess';
import { isTrainingActive, type Repertoire } from '@mychess/domain';
import { REPEATABLE_READ, type Executor } from '../client';
import {
  graphRows,
  ownRepertoireRows,
  type LoadedRepertoire,
} from '../repertoires/repository';
import {
  liveRepertoires,
  loadLive,
  type LiveAssignment,
  type LiveRepertoire,
} from './player-live';

/** The player's own repertoires, oldest first, loaded through the `own` scope. */
async function ownLoaded(
  tx: Executor,
  playerId: string,
): Promise<LoadedRepertoire[]> {
  const out: LoadedRepertoire[] = [];
  for (const repertoire of await ownRepertoireRows(tx, playerId))
    out.push({
      repertoire,
      graph: await graphRows(tx, repertoire.id, repertoire.side),
    });
  return out;
}

/**
 * What `playerId` trains, loaded (S6's seam, lead decision 9): their own
 * repertoires oldest first, and those they have live by assignment
 * (usableAssignments: a forked one is absent, R-128). Exported for
 * training/entries.ts only, not from the package index; run it inside the
 * caller's REPEATABLE_READ transaction.
 */
export async function trainingSources(
  tx: Executor,
  playerId: string,
): Promise<{
  readonly own: LoadedRepertoire[];
  readonly assigned: LiveAssignment[];
}> {
  return {
    own: await ownLoaded(tx, playerId),
    assigned: await loadLive(tx, playerId),
  };
}

/**
 * trainingSources without the graphs: the rows of what `playerId` trains,
 * for a read that lists them (Settings, R-238). Exported for
 * training/entries.ts only; run it inside the caller's transaction.
 */
export async function trainingRows(
  tx: Executor,
  playerId: string,
): Promise<{
  readonly own: Repertoire[];
  readonly assigned: LiveRepertoire[];
}> {
  return {
    own: await ownRepertoireRows(tx, playerId),
    assigned: await liveRepertoires(tx, playerId),
  };
}

/**
 * Every repertoire `playerId` trains (S6's seam, lead decision 9): their
 * own, then those they have live by assignment, a paused one inactive
 * (R-46). A forked one is absent; the fork is one of their own (R-128).
 */
export function trainingRepertoires(
  db: Executor,
  playerId: string,
): Promise<TrainingRepertoire[]> {
  return db.transaction(async (tx) => {
    const { own, assigned } = await trainingSources(tx, playerId);
    return [
      ...own.map(({ repertoire, graph }) => ({
        id: repertoire.id,
        graph,
        active: true,
      })),
      ...assigned.map(({ assignment, loaded }) => ({
        id: assignment.repertoireId,
        graph: loaded.graph,
        active: isTrainingActive(assignment.pausedAt),
      })),
    ];
  }, REPEATABLE_READ);
}
