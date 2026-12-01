// What a repertoire page shows of the viewer's training: plain data the
// server's loader (server/training.ts, repertoireTraining) fills and the
// page's client components render. Types only, so both sides share them
// without a client component importing the server module.
import type {
  RepertoireLearning,
  Standing,
  TrainingCounts,
} from '@mychess/chess';

/**
 * What a repertoire page offers a viewer who may train it now: Review with
 * its counts, and its learning as chess answers it (repertoireLearning):
 * each chapter's Learn chapter (R-272, R-275), and whether today's
 * chapters are used while moves are left (decision 11), with the
 * repertoire's chapters a day for the line that says so. One value, so
 * the limit line and the chapters' states agree.
 */
export interface TrainNow extends RepertoireLearning {
  readonly repertoireId: string;
  readonly counts: TrainingCounts;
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
