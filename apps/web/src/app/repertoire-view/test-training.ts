// The repertoire page's training, as the component tests build it: nothing
// due, no chapter to learn and no standing, with each test overriding what
// it is about. Whether today's chapters are used comes from chess's own
// read of a day (`learningOn`), so a test cannot build a limit line that
// disagrees with the chapters' states.
import {
  allowanceOf,
  repertoireLearning,
  type RepertoireGraph,
  type RepertoireLearning,
  type Standing,
} from '@mychess/chess';
import type {
  RepertoireTraining,
  TrainNow,
} from '../../lib/repertoire-training';

const REPERTOIRE = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';

/** A standing with no own moves: nothing learned to show. */
const NO_STANDING: Standing = {
  counts: { notStarted: 0, skipped: 0, due: 0, learned: 0 },
  mastered: false,
};

type ChapterStandings = RepertoireTraining['chapters'];

/** Nothing to learn: no chapters, no limit. */
const NO_LEARNING: RepertoireLearning = {
  start: { kind: 'nothingLeft' },
  chapterId: null,
  learnStates: {},
  chaptersPerDay: 1,
  limitReached: false,
};

/** One repertoire's day, as `learningOn` reads it. */
export interface LearningDay {
  /** Its own moves already tracked. */
  readonly tracked?: readonly string[];
  /** Its open chapter (R-270). */
  readonly open?: string;
  /** Its chapters a day (R-269); 1 by default. */
  readonly chaptersPerDay?: number;
  /** The chapters it started today. */
  readonly started?: number;
}

/** Chess's read of `graph`'s learning on `day` (repertoireLearning). */
export function learningOn(
  graph: RepertoireGraph,
  day: LearningDay = {},
): RepertoireLearning {
  return repertoireLearning(
    {
      repertoires: [{ id: REPERTOIRE, graph, active: true }],
      tracked: new Set(day.tracked),
      allowance: allowanceOf({
        chaptersPerDay: day.chaptersPerDay ?? 1,
        started: [[REPERTOIRE, day.started ?? 0]],
      }),
      openChapters: new Map(
        day.open === undefined ? [] : [[REPERTOIRE, day.open]],
      ),
    },
    REPERTOIRE,
  );
}

/**
 * What a test sets: the repertoire and its counts, and either chapter
 * states alone (no limit) or a whole `learning` read from chess.
 */
export interface TrainOverrides {
  readonly repertoireId?: string;
  readonly counts?: TrainNow['counts'];
  readonly learnStates?: RepertoireLearning['learnStates'];
  readonly learning?: RepertoireLearning;
}

/** A `TrainNow` with `overrides` over a trained, empty-handed default. */
function trainNow({ learning, ...overrides }: TrainOverrides): TrainNow {
  return {
    repertoireId: REPERTOIRE,
    counts: { due: 0 },
    ...(learning ?? NO_LEARNING),
    ...overrides,
  };
}

/**
 * What the page's loader gives a viewer who trains it now: `standing`, each
 * chapter's, and a `trainNow` with `overrides`.
 */
export function pageTraining(
  overrides: TrainOverrides,
  standing: Standing = NO_STANDING,
  chapters: ChapterStandings = {},
): RepertoireTraining {
  return { standing, chapters, trainable: trainNow(overrides) };
}

/**
 * What the loader gives with nothing to train now, as while paused (R-46,
 * R-228): the standings only.
 */
export const standingsOnly = (
  standing: Standing,
  chapters: ChapterStandings = {},
): RepertoireTraining => ({ standing, chapters, trainable: null });
