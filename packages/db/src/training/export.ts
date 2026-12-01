/** The account's training in its export (R-40, S6, R-276). */
import {
  sideSchema,
  type ChapterTitles,
  type RepertoireGraph,
} from '@mychess/chess';
import { RESULT_KINDS, type ResultKind } from '@mychess/domain';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { REPEATABLE_READ, type Executor } from '../client';
import { iso, notedMove } from '../export-values';
import { graphRows } from '../repertoires/repository';
import { repertoires } from '../schema';
import { chapterLearning, reviewResults, reviews } from '../training-schema';

/**
 * The account's training (S6): its Reviews and every result it sent, each
 * move as notes are, and the chapters it started (R-276) by repertoire name
 * and chapter title; never a repertoire id.
 */
export interface TrainingExport {
  /** By move key. */
  readonly reviews: readonly {
    readonly position: string;
    readonly san: string;
    readonly due: string;
    /** When a learn pass started it (R-55), or null. */
    readonly learnedAt: string | null;
    /** When "I know this" started it (R-58, before R-274), or null. */
    readonly skippedAt: string | null;
    /** The lapse history (R-56), oldest first. */
    readonly lapseTimes: readonly string[];
  }[];
  /** In answer order. */
  readonly results: readonly {
    readonly position: string;
    readonly san: string;
    readonly kind: ResultKind;
    readonly answeredAt: string;
    readonly applied: boolean;
  }[];
  /** Each chapter started (R-276), oldest start first. */
  readonly chapters: readonly {
    readonly repertoire: string;
    /** Its title as `exportedTraining`'s titles give it. */
    readonly chapter: string;
    readonly startedAt: string;
    /** When it was completed (R-270), or null while it is in progress. */
    readonly completedAt: string | null;
  }[];
}

const reviewRowsSchema = z.array(
  z.object({
    moveKey: z.string(),
    due: z.date(),
    learnedAt: z.date().nullable(),
    skippedAt: z.date().nullable(),
    lapseTimes: z.array(z.date()),
  }),
);

const resultRowsSchema = z.array(
  z.object({
    moveKey: z.string(),
    kind: z.enum(RESULT_KINDS),
    answeredAt: z.date(),
    applied: z.boolean(),
  }),
);

const chapterRowsSchema = z.array(
  z.object({
    repertoireId: z.string(),
    repertoire: z.string(),
    side: sideSchema,
    chapterId: z.string(),
    startedAt: z.date(),
    completedAt: z.date().nullable(),
  }),
);

type ChapterRow = z.infer<typeof chapterRowsSchema>[number];

/** Each chapter titled by its id: the titles when the caller gives none. */
const idTitles: ChapterTitles = () => (chapter) => chapter.id;

/** The titles of the chapters of `graph`, by chapter id. */
function titlesIn(
  graph: RepertoireGraph,
  titles: ChapterTitles,
): Map<string, string> {
  const title = titles(graph);
  return new Map(graph.chapters.map((c) => [c.id, title(c)]));
}

/**
 * Each chapter's title, keyed `repertoireId|chapterId`, over the graphs of
 * the repertoires `rows` name, read on `tx`.
 */
async function chapterTitlesOf(
  tx: Executor,
  rows: readonly ChapterRow[],
  titles: ChapterTitles,
): Promise<Map<string, string>> {
  const byKey = new Map<string, string>();
  const sides = new Map(rows.map((row) => [row.repertoireId, row.side]));
  for (const [repertoireId, side] of sides)
    for (const [chapterId, title] of titlesIn(
      await graphRows(tx, repertoireId, side),
      titles,
    ))
      byKey.set(`${repertoireId}|${chapterId}`, title);
  return byKey;
}

/**
 * The account's own chapter learning (R-276), oldest start first, rows and
 * graphs read in one snapshot so they agree.
 */
function exportedChapters(
  db: Executor,
  id: string,
  titles: ChapterTitles,
): Promise<TrainingExport['chapters']> {
  return db.transaction(async (tx) => {
    const rows = chapterRowsSchema.parse(
      await tx
        .select({
          repertoireId: chapterLearning.repertoireId,
          repertoire: repertoires.name,
          side: repertoires.side,
          chapterId: chapterLearning.chapterId,
          startedAt: chapterLearning.startedAt,
          completedAt: chapterLearning.completedAt,
        })
        .from(chapterLearning)
        .innerJoin(
          repertoires,
          eq(repertoires.id, chapterLearning.repertoireId),
        )
        .where(eq(chapterLearning.playerId, id))
        .orderBy(
          asc(chapterLearning.startedAt),
          asc(chapterLearning.repertoireId),
          asc(chapterLearning.chapterId),
        ),
    );
    const titled = await chapterTitlesOf(tx, rows, titles);
    return rows.map((row) => ({
      repertoire: row.repertoire,
      // A row's chapter is in its graph: the chapter FK cascades, one snapshot.
      chapter: titled.get(`${row.repertoireId}|${row.chapterId}`) ?? '',
      startedAt: row.startedAt.toISOString(),
      completedAt: iso(row.completedAt),
    }));
  }, REPEATABLE_READ);
}

/**
 * The account's own Reviews, training results and chapter learning (S6,
 * R-276), each chapter called as `titles` calls it (by default its id).
 */
export async function exportedTraining(
  db: Executor,
  id: string,
  titles: ChapterTitles = idTitles,
): Promise<TrainingExport> {
  const reviewRows = reviewRowsSchema.parse(
    await db
      .select({
        moveKey: reviews.moveKey,
        due: reviews.due,
        learnedAt: reviews.learnedAt,
        skippedAt: reviews.skippedAt,
        lapseTimes: reviews.lapseTimes,
      })
      .from(reviews)
      .where(eq(reviews.playerId, id))
      .orderBy(asc(reviews.moveKey)),
  );
  const resultRows = resultRowsSchema.parse(
    await db
      .select({
        moveKey: reviewResults.moveKey,
        kind: reviewResults.kind,
        answeredAt: reviewResults.answeredAt,
        applied: reviewResults.applied,
      })
      .from(reviewResults)
      .where(eq(reviewResults.playerId, id))
      .orderBy(asc(reviewResults.answeredAt), asc(reviewResults.resultId)),
  );
  return {
    reviews: reviewRows.map((row) => ({
      ...notedMove(row.moveKey),
      due: row.due.toISOString(),
      learnedAt: iso(row.learnedAt),
      skippedAt: iso(row.skippedAt),
      lapseTimes: row.lapseTimes.map((at) => at.toISOString()),
    })),
    results: resultRows.map((row) => ({
      ...notedMove(row.moveKey),
      kind: row.kind,
      answeredAt: row.answeredAt.toISOString(),
      applied: row.applied,
    })),
    chapters: await exportedChapters(db, id, titles),
  };
}
