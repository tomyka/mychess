/**
 * Chapter learning as stored (R-269, R-270, R-271): the open chapter by
 * repertoire, the chapters started in a day, the write a learned move makes
 * inside `recordResults`'s transaction, and the completion an edit makes
 * inside `editRepertoire`'s. Chess decides what is in progress and what is
 * complete (`inProgress`, `isChapterComplete`); this module loads the facts
 * and writes. The day's chapter allowance is enforced where a learn session
 * starts (`canLearn`), not here: a learned result opens its chapter whatever
 * the day's count. Every read for a player filters by that player.
 */
import {
  inProgress,
  isChapterComplete,
  untrackedIn,
  type RepertoireGraph,
} from '@mychess/chess';
import { and, count, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from '../client';
import { chapterLearning, reviews } from '../training-schema';

const openRowsSchema = z.array(
  z.object({ repertoireId: z.string(), chapterId: z.string() }),
);

/** The player's open chapter by repertoire id. */
export async function openChapters(
  db: Executor,
  playerId: string,
): Promise<Map<string, string>> {
  const rows = openRowsSchema.parse(
    await db
      .select({
        repertoireId: chapterLearning.repertoireId,
        chapterId: chapterLearning.chapterId,
      })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          isNull(chapterLearning.completedAt),
        ),
      ),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.chapterId]));
}

const startedRowsSchema = z.array(
  z.object({ repertoireId: z.string(), n: z.number().int() }),
);

/** Chapters the player started in [from, to), by repertoire (R-269). */
export async function chaptersStartedBetween(
  db: Executor,
  playerId: string,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const rows = startedRowsSchema.parse(
    await db
      .select({ repertoireId: chapterLearning.repertoireId, n: count() })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          gte(chapterLearning.startedAt, from),
          lt(chapterLearning.startedAt, to),
        ),
      )
      .groupBy(chapterLearning.repertoireId),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.n]));
}

/** The own keys of `chapterIds`, each once. */
const ownKeysOf = (
  graph: RepertoireGraph,
  chapterIds: Iterable<string>,
): string[] => [
  ...new Set(
    [...chapterIds].flatMap((id) => untrackedIn(graph, id, new Set())),
  ),
];

const trackedRowsSchema = z.array(
  z.object({ playerId: z.string(), moveKey: z.string() }),
);

/**
 * Which of `keys` each of `playerIds` has a Review of (tracked, R-181), by
 * player; a player with none is absent.
 */
async function trackedBy(
  tx: Executor,
  playerIds: readonly string[],
  keys: readonly string[],
): Promise<Map<string, Set<string>>> {
  const tracked = new Map<string, Set<string>>();
  if (keys.length === 0 || playerIds.length === 0) return tracked;
  const rows = trackedRowsSchema.parse(
    await tx
      .select({ playerId: reviews.playerId, moveKey: reviews.moveKey })
      .from(reviews)
      .where(
        and(
          inArray(reviews.playerId, [...playerIds]),
          inArray(reviews.moveKey, [...keys]),
        ),
      ),
  );
  for (const { playerId, moveKey } of rows)
    tracked.set(playerId, (tracked.get(playerId) ?? new Set()).add(moveKey));
  return tracked;
}

/** The own keys of `chapterId` that `playerId` has a Review of. */
const trackedOfChapter = async (
  tx: Executor,
  playerId: string,
  graph: RepertoireGraph,
  chapterId: string,
): Promise<ReadonlySet<string>> =>
  (await trackedBy(tx, [playerId], ownKeysOf(graph, [chapterId]))).get(
    playerId,
  ) ?? new Set();

/** Completes the open row of the repertoire of each of `playerIds`. */
const closeOpen = (
  tx: Executor,
  repertoireId: string,
  playerIds: readonly string[],
  now: Date,
) =>
  tx
    .update(chapterLearning)
    .set({ completedAt: now })
    .where(
      and(
        eq(chapterLearning.repertoireId, repertoireId),
        isNull(chapterLearning.completedAt),
        inArray(chapterLearning.playerId, [...playerIds]),
      ),
    );

/** What one learned move tells chapter learning. */
export interface ChapterLearned {
  readonly playerId: string;
  readonly repertoireId: string;
  readonly graph: RepertoireGraph;
  /** The chapter the result names; one not holding `moveKey` starts nothing. */
  readonly chapterId: string;
  readonly moveKey: string;
  /** When the move was learned: a new row starts then. */
  readonly at: Date;
  readonly now: Date;
}

/**
 * Opens `chapterId` unless another chapter is genuinely in progress (plan
 * decision 3); an open row of another chapter that reads complete (its
 * last moves were tracked elsewhere, R-270) is closed first. True when
 * `chapterId` is the open chapter afterwards.
 */
async function openChapter(tx: Tx, learned: ChapterLearned): Promise<boolean> {
  const { playerId, repertoireId, graph, chapterId, at, now } = learned;
  const openId = (await openChapters(tx, playerId)).get(repertoireId);
  // The move just recorded may have been the open chapter's last: still its own.
  if (openId === chapterId) return true;
  if (openId !== undefined) {
    const open = new Map([[repertoireId, openId]]);
    const tracked = await trackedOfChapter(tx, playerId, graph, openId);
    if (inProgress(graph, repertoireId, open, tracked) !== null) return false;
    await closeOpen(tx, repertoireId, [playerId], now);
  }
  await tx
    .insert(chapterLearning)
    .values({ playerId, repertoireId, chapterId, startedAt: at });
  return true;
}

/** Whether `chapterId` holds `moveKey` as one of its own moves. */
const holds = (graph: RepertoireGraph, chapterId: string, moveKey: string) =>
  untrackedIn(graph, chapterId, new Set()).includes(moveKey);

/**
 * After a learned move was recorded (its Review exists): opens its chapter
 * when nothing else is in progress (`openChapter`), then completes that
 * chapter once it has no untracked moves (R-270). A chapter that does not
 * hold the move (a stale tab, a forged result) starts nothing. Run inside
 * `recordResults`'s transaction.
 */
export async function noteChapterLearned(
  tx: Tx,
  learned: ChapterLearned,
): Promise<void> {
  const { playerId, repertoireId, graph, chapterId, moveKey, now } = learned;
  if (!holds(graph, chapterId, moveKey)) return;
  if (!(await openChapter(tx, learned))) return;
  const tracked = await trackedOfChapter(tx, playerId, graph, chapterId);
  if (isChapterComplete(graph, chapterId, tracked))
    await closeOpen(tx, repertoireId, [playerId], now);
}

const openOfRepertoireSchema = z.array(
  z.object({ playerId: z.string(), chapterId: z.string() }),
);

/**
 * After an edit of repertoire `repertoireId` was written (`graph` is the
 * graph as saved): completes, in one statement, every player's open row
 * whose chapter has no untracked own move left for that player (R-271), so
 * a later edit adding moves does not reopen it. A deleted chapter's rows
 * went by cascade. Run inside `editRepertoire`'s transaction.
 */
export async function completeEmptiedChapters(
  tx: Executor,
  repertoireId: string,
  graph: RepertoireGraph,
  now: Date,
): Promise<void> {
  const open = openOfRepertoireSchema.parse(
    await tx
      .select({
        playerId: chapterLearning.playerId,
        chapterId: chapterLearning.chapterId,
      })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.repertoireId, repertoireId),
          isNull(chapterLearning.completedAt),
        ),
      ),
  );
  if (open.length === 0) return;
  const tracked = await trackedBy(
    tx,
    open.map((row) => row.playerId),
    ownKeysOf(graph, new Set(open.map((row) => row.chapterId))),
  );
  const emptied = open
    .filter(({ playerId, chapterId }) =>
      isChapterComplete(graph, chapterId, tracked.get(playerId) ?? new Set()),
    )
    .map((row) => row.playerId);
  if (emptied.length > 0) await closeOpen(tx, repertoireId, emptied, now);
}
