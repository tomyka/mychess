// A training snapshot as chess's training day: the rules of what is due,
// what may be learned and where the repertoires stand are chess's
// (training-day); this only reads a snapshot's parts into it. One builder
// serves both sides: the browser's drills read the page's plain data
// (`dayOf`, with the focus the page names and the moves the browser still
// queues), the server's loaders the snapshot's Maps and Sets
// (server/training.ts).
import {
  allowanceOf,
  withLearned,
  type ReviewState,
  type TrainingDay,
  type TrainingRepertoire,
} from '@mychess/chess';
import { dayStart, type TrainingSettings } from '@mychess/domain';
import type { TrainingData } from './training-data';

/** What a training day is built from, as arrays or as a snapshot's Maps and Sets. */
export interface DayParts {
  /** In the learn order (R-145). */
  readonly repertoires: Iterable<TrainingRepertoire>;
  readonly reviews: Iterable<ReviewState>;
  readonly tracked: Iterable<string>;
  readonly knownWithoutLearning: Iterable<string>;
  /** New moves learned today by repertoire (R-238). */
  readonly learnedToday: Iterable<readonly [string, number]>;
  /** The player's own new moves a day by repertoire (R-238). */
  readonly newPerDayOf: Iterable<readonly [string, number]>;
  readonly settings: TrainingSettings;
}

/**
 * The training day of `parts`, without a focus: the Reviews by key, the
 * player's session size as its limits (R-62), and its Allowance: the
 * player's default new moves a day (R-146), each repertoire's own number
 * and the moves each learned today (R-238).
 */
export function trainingDay(parts: DayParts): TrainingDay {
  return {
    repertoires: [...parts.repertoires],
    reviews: new Map(Array.from(parts.reviews, (r) => [r.key, r])),
    tracked: new Set(parts.tracked),
    knownWithoutLearning: new Set(parts.knownWithoutLearning),
    allowance: allowanceOf({
      newPerDay: parts.settings.newPerDay,
      own: parts.newPerDayOf,
      taught: parts.learnedToday,
    }),
    limits: { reviews: parts.settings.sessionSize },
  };
}

/** The training day `data` holds, caught up with the moves still queued. */
export function dayOf(
  data: Pick<
    TrainingData,
    | 'entries'
    | 'reviews'
    | 'tracked'
    | 'knownWithoutLearning'
    | 'learnedToday'
    | 'newPerDayOf'
    | 'settings'
    | 'now'
    | 'queued'
    | 'focus'
  >,
): TrainingDay {
  const day: TrainingDay = {
    ...trainingDay({
      ...data,
      repertoires: data.entries.map(({ id, graph, active }) => ({
        id,
        graph,
        active,
      })),
    }),
    ...(data.focus === undefined ? {} : { focus: data.focus }),
  };
  return data.queued === undefined
    ? day
    : withLearned(day, data.queued, dayStart(data.now));
}
