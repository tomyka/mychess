// What a repertoire page shows of the viewer's training: plain data the
// server's loader (server/training.ts, repertoireTraining) fills and the
// page's client components render. Types only, so both sides share them
// without a client component importing the server module.
import type {
  ChapterLearnState,
  Standing,
  TrainingCounts,
} from '@mychess/chess';

/**
 * What a repertoire page offers a viewer who may train it now: Review with
 * its counts, each chapter's Learn chapter (R-272, R-275), and whether
 * today's chapters are used while moves are left (decision 11), with the
 * repertoire's chapters a day for the line that says so.
 */
export interface TrainNow {
  readonly repertoireId: string;
  readonly counts: TrainingCounts;
  /** Each chapter's Learn chapter state (R-270, R-275), by chapter id. */
  readonly learnStates: Readonly<Record<string, ChapterLearnState>>;
  /** The repertoire's chapters a day (R-269), for the limit line. */
  readonly chaptersPerDay: number;
  readonly limitReached: boolean;
}

/**
 * What a repertoire page shows of the viewer's training: its R-151
 * standing and each chapter's (R-225), kept while paused (R-222, R-228),
 * and what they may train now, null while it trains nothing (a paused
 * assignment, R-46).
 */
export interface RepertoireTraining {
  readonly standing: Standing;
  /** Each chapter's standing by chapter id. */
  readonly chapters: Readonly<Record<string, Standing>>;
  readonly trainable: TrainNow | null;
}
