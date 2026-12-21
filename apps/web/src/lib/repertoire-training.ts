// What a repertoire page shows of the viewer's training: plain data the
// server's loader (server/training.ts, repertoireTraining) fills and the
// page's client components render. Types only, so both sides share them
// without a client component importing the server module.
import type {
  DeadlineOutlook,
  RepertoireLearning,
  Standing,
  TrainingCounts,
} from '@mychess/chess';

/**
 * An assignment's deadline estimate when the player would finish learning
 * it late, or never at 0 a day, with the raise that would finish in time
 * (R-317); an estimate in time is not shown, so it is not this.
 */
export type LateDeadline = Exclude<
  DeadlineOutlook,
  { readonly kind: 'onTime' }
>;

/**
 * What a repertoire page offers a viewer who may train it now: Review with
 * its counts, and its learning as chess answers it (repertoireLearning):
 * each variation's Learn variation (R-272, R-275), and whether today's
 * variations are used while moves are left (decision 11), with the
 * repertoire's variations a day for the line that says so. One value, so
 * the limit line and the variations' states agree.
 */
export interface TrainNow extends RepertoireLearning {
  readonly repertoireId: string;
  readonly counts: TrainingCounts;
}

/**
 * What a repertoire page shows of the viewer's training: its R-151
 * standing and each variation's (R-225), kept while paused (R-222, R-228),
 * and what they may train now, null while it trains nothing (a paused
 * assignment, R-46).
 */
export interface RepertoireTraining {
  readonly standing: Standing;
  /** Its own moves mastered, as a rounded-down percentage (R-322); null with none learned. */
  readonly masteredShare: number | null;
  /** Each variation's standing by variation id. */
  readonly variations: Readonly<Record<string, Standing>>;
  readonly trainable: TrainNow | null;
  /** An assignment's late deadline estimate (R-317); null when in time, learned or without one. */
  readonly late: LateDeadline | null;
}
