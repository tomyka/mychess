import 'server-only';
// What the training page starts from (S6 decision 1): the session
// account's snapshot as plain data the browser builds its queue and learn
// plan from. The page reads the database only through this loader, which
// starts from the session account: a value from the URL only narrows the
// scope, and the snapshot query checks it is a repertoire the player trains.
import {
  dayToPlain,
  catchUpDays,
  forecastAhead,
  learningHeld,
  type PaceChoice,
  reviewLimits,
  nextDue,
  nextLearn,
  progressOf,
  repertoireLearning,
  standingOf,
  todayRows,
  trackedReviews,
  trainingCounts,
  type LearnFocus,
  type NextLearn,
  type RepertoireProgress,
  type TodayRow,
  type TrainingCounts,
  type TrainingDay,
  fromGamesCount,
  playerKeys,
  type ReviewPriority,
  type TrainingMode,
} from '@mychess/chess';
import {
  accountRepertoires,
  coachNotesOn,
  forkCoachNotesOn,
  type AccountRepertoire,
  trainingSnapshot,
  gamePriority,
  recheckGames,
  traceGames,
  type TrainingScope,
  type TrainingSnapshot,
} from '@mychess/db';
import {
  dayEnd,
  dayStart,
  estimatedMinutes,
  paceOfSettings,
  type Account,
  type OwnCoachNote,
} from '@mychess/domain';
import { cache } from 'react';
import type { RepertoireTraining, TrainNow } from '../lib/repertoire-training';
import type { TrainingData } from '../lib/training-data';
import { lateDeadline } from './deadline-late';
import { variationTitlesOf } from './variation-names';
import { getDb } from './db';

/** The training data the snapshot holds: all of it but the coach notes. */
type SnapshotData = Omit<TrainingData, 'coachNotes'>;

/** A note read from the db, as the browser gets it: no coach account id. */
const ownNote =
  (repertoireId: string, source: OwnCoachNote['source']) =>
  (
    note: Pick<OwnCoachNote, 'moveKey' | 'coachName' | 'text'>,
  ): OwnCoachNote => ({
    repertoireId,
    moveKey: note.moveKey,
    coachName: note.coachName,
    text: note.text,
    source,
  });

/**
 * The coach notes on the session account's own repertoire `repertoireId`:
 * the one its fork kept, and each sharing coach's. Both reads filter by
 * owner.
 */
async function ownCoachNotes(
  account: Account,
  repertoireId: string,
): Promise<OwnCoachNote[]> {
  const [kept, shared] = await Promise.all([
    forkCoachNotesOn(getDb(), account.id, repertoireId),
    coachNotesOn(getDb(), account.id, repertoireId),
  ]);
  return [
    ...kept.map(ownNote(repertoireId, 'fork')),
    ...shared.map(ownNote(repertoireId, 'shared')),
  ];
}

/**
 * A snapshot of the session account's training, the instant it was read
 * at, and what their real games say of its moves (R-315).
 */
interface SnapshotRead {
  readonly snapshot: TrainingSnapshot;
  readonly now: Date;
  readonly priority: ReviewPriority;
}

/** What the account's games of the period say of the moves `snapshot` holds (R-315). */
const gamesPriority = (
  account: Account,
  snapshot: TrainingSnapshot,
  now: Date,
): Promise<ReviewPriority> =>
  gamePriority(
    getDb(),
    account.id,
    [
      ...new Set(
        snapshot.entries.flatMap(({ repertoire }) =>
          playerKeys(repertoire.graph),
        ),
      ),
    ],
    now,
  );

/** The session account's snapshot for `scope`, read now. */
async function readSnapshot(
  account: Account,
  scope: TrainingScope,
): Promise<SnapshotRead | undefined> {
  const now = new Date();
  const snapshot = await trainingSnapshot(getDb(), account.id, scope, now);
  if (snapshot === undefined) return undefined;
  return {
    snapshot,
    now,
    priority: await gamesPriority(account, snapshot, now),
  };
}

/**
 * The training day a snapshot holds, without a focus: the one place the
 * server reads a snapshot into a day. The page gets it as chess's plain
 * day (dayToPlain), so the browser decodes this same day. Its limits are
 * the player's review budget less what they reviewed today, over
 * every scope (reviewLimits: R-300, reversing R-278); its Allowance and open variations the
 * snapshot's (R-269, R-270); its priority what the player's games say
 * (R-315).
 */
const snapshotDay = ({ snapshot, priority }: SnapshotRead): TrainingDay => ({
  repertoires: snapshot.entries.map(({ repertoire }) => ({
    id: repertoire.id,
    graph: repertoire.graph,
    paused: repertoire.paused,
  })),
  reviews: snapshot.reviews,
  tracked: snapshot.tracked,
  skippedLearnPass: snapshot.skippedLearnPass,
  allowance: snapshot.allowance,
  openVariations: snapshot.openVariations,
  limits: reviewLimits(snapshot.settings.reviewBudget, snapshot.reviewedToday),
  priority,
});

type SnapshotEntry = TrainingSnapshot['entries'][number];

/**
 * A snapshot entry as plain data. The snapshot names the coach of every
 * assigned entry (it throws otherwise), so a missing name is a programmer
 * error here too.
 */
function dataEntry(entry: SnapshotEntry): TrainingData['entries'][number] {
  const { repertoire, name, side } = entry;
  const base = {
    id: repertoire.id,
    name,
    side,
    paused: repertoire.paused,
    graph: repertoire.graph,
    variationTitles: variationTitlesOf(repertoire.graph),
  };
  if (entry.kind === 'own') return { ...base, kind: 'own' };
  if (entry.coachName === null)
    throw new Error('an assigned training entry names its coach');
  return { ...base, kind: 'assigned', coachName: entry.coachName };
}

/** A snapshot over `scope` as the plain data the browser gets, for `mode`. */
function snapshotData(read: SnapshotRead, mode: TrainingMode): SnapshotData {
  const { snapshot, now } = read;
  return {
    mode,
    entries: snapshot.entries.map(dataEntry),
    others: snapshot.others.map(({ id, name, side, graph }) => ({
      id,
      name,
      side,
      graph,
    })),
    ...dayToPlain(snapshotDay(read)),
    learnArrows: snapshot.settings.learnArrows,
    reviewBudget: snapshot.settings.reviewBudget,
    breakEvery: snapshot.settings.breakEvery,
    now,
  };
}

/**
 * The session account's training data for `scope`, or undefined when the
 * scope names a repertoire they do not train (the page's 404). The coach
 * notes are read for their own repertoires only: an assigned one's are its
 * comments (R-102), named with its entry's coachName. A `focus` (R-206)
 * narrows what a learn session plans; one the repertoire does not have
 * plans nothing.
 */
export async function loadTraining(
  account: Account,
  mode: TrainingMode,
  scope: TrainingScope,
  focus: LearnFocus | null = null,
): Promise<TrainingData | undefined> {
  const read = await readSnapshot(account, scope);
  if (read === undefined) return undefined;
  const data = snapshotData(read, mode);
  const own = data.entries.filter((entry) => entry.kind === 'own');
  const notes = await Promise.all(
    own.map((entry) => ownCoachNotes(account, entry.id)),
  );
  return {
    ...data,
    coachNotes: notes.flat(),
    ...(focus === null ? {} : { focus }),
  };
}

/**
 * The session account's every repertoire, its traced games checked against
 * what it trains now (#499); read again when that applied a mistake, so
 * Today has the moves it lapsed due.
 */
async function checkedRead(account: Account, now: Date) {
  const read = await accountRepertoires(getDb(), account.id, now);
  const changed = await recheckGames(getDb(), account.id, read.trained, now);
  return changed > 0 ? accountRepertoires(getDb(), account.id, now) : read;
}

/**
 * The session account's every repertoire (accountRepertoires) and its
 * all-repertoire training snapshot, one db read, with its training day,
 * built once per request: Today's summary, the repertoire cards and the
 * shell's badge share the read and the day object, so chess works out its
 * learn outlook (each repertoire's learn plan) once for all of them.
 * `cache` matches arguments by identity, which holds: `getAccount`
 * (server/session.ts) is itself request-cached, so every caller in a
 * request passes the same Account object.
 */
export const trainingDay = cache(async (account: Account): Promise<DayRead> => {
  const now = new Date();
  // Games stored before #498, or not yet read, are traced first (R-315):
  // a query that finds none on most requests.
  await traceGames(getDb(), account.id, now);
  const read = await checkedRead(account, now);
  const priority = await gamesPriority(account, read.snapshot, now);
  return {
    ...read,
    now,
    priority,
    day: snapshotDay({ snapshot: read.snapshot, now, priority }),
  };
});

/** Every repertoire the account has, its all-repertoire snapshot read and its training day. */
interface DayRead extends SnapshotRead {
  readonly repertoires: readonly AccountRepertoire[];
  readonly day: TrainingDay;
}

/** Today's summary (U1-M1-3): what is due and to learn, before starting. */
export interface TodaySummary extends TrainingCounts {
  /**
   * Every Review due now (R-300): `due` is today's share of them, cut at
   * the Review budget left, so `waiting` is the backlog behind it.
   */
  readonly waiting: number;
  /** Whole days to clear `waiting` at the Review budget a day (R-302). */
  readonly catchUpDays: number;
  /** The pace the player's settings sit on (R-301). */
  readonly pace: PaceChoice;
  /** Starting a new variation is held back: too many Reviews wait (R-302). */
  readonly learningHeld: boolean;
  /** The estimated minutes the due moves take, rounded up. */
  readonly minutes: number;
  /** The earliest Review due after now, or null. */
  readonly nextDue: Date | null;
  /** The repertoire and variation the hero's Learn teaches (R-239, R-273), or null when none may learn. */
  readonly learn: NextLearn | null;
  /** The Reviews of today and each of the next six days (R-303, R-311). */
  readonly forecast: readonly number[];
  /** Of today's due moves, those the player's games set first (R-315). */
  readonly fromGames: number;
}

/** The days Today's forecast covers: today and the next six (R-311). */
const FORECAST_DAYS = 7;

/**
 * The Reviews of today and the next six days (chess's forecastAhead):
 * today at the budget left (the snapshot day's limit), the days after at
 * the whole `budget`.
 */
const weekAhead = (day: TrainingDay, budget: number, now: Date): number[] =>
  forecastAhead(
    day.reviews.values(),
    { left: day.limits.reviews, daily: budget },
    { start: dayStart(now), end: dayEnd(now) },
    FORECAST_DAYS,
  );

/**
 * The session account's Today summary over every repertoire they train
 * (R-142): every due move, not a session's worth, and the variation the next
 * repertoire that may learn one teaches today, with its new moves and that
 * repertoire (R-239, R-273). Cheap enough for the shell's badge on every
 * page: it computes no rows.
 */
async function loadTodaySummary(account: Account): Promise<TodaySummary> {
  const { day, now, snapshot } = await trainingDay(account);
  const { due: waiting } = trainingCounts(day, now);
  const { reviewBudget, learningHold } = snapshot.settings;
  const due = Math.min(waiting, day.limits.reviews);
  return {
    due,
    waiting,
    catchUpDays: catchUpDays(waiting, reviewBudget),
    learningHeld: learningHeld(waiting, learningHold),
    pace: paceOfSettings({
      ...snapshot.settings,
      variationsPerDay: snapshot.allowance.variationsPerDay,
    }),
    minutes: estimatedMinutes(due),
    nextDue: nextDue(day, now),
    learn: nextLearn(day),
    forecast: weekAhead(day, reviewBudget, now),
    fromGames: fromGamesCount(day, now),
  };
}

/** todaySummary once per request: Today and the shell's badge share it. */
export const todaySummary = cache(loadTodaySummary);

/**
 * The session account's training rows for today (todayRows, R-221): every
 * repertoire they train, those with due moves first, each with its due
 * count, new moves to learn, action and standing. The cards read it; the
 * per-repertoire work stays off the shell's badge.
 */
async function loadTrainedRows(account: Account): Promise<TodayRow[]> {
  const { day, now } = await trainingDay(account);
  return todayRows(day, now);
}

/** trainedRows once per request. */
export const trainedRows = cache(loadTrainedRows);

/** The trainable part of `entry` on `day` as of `now`. */
function trainNow(entry: SnapshotEntry, day: TrainingDay, now: Date): TrainNow {
  const { id } = entry.repertoire;
  return {
    repertoireId: id,
    counts: trainingCounts(day, now),
    ...repertoireLearning(day, id),
  };
}

/** The standing of a repertoire's `progress` and of each of its variations. */
function standingsOf(
  progress: RepertoireProgress,
): Pick<RepertoireTraining, 'standing' | 'variations'> {
  return {
    standing: standingOf(progress),
    variations: Object.fromEntries(
      progress.variations.map((variation) => [
        variation.variation.id,
        standingOf(variation),
      ]),
    ),
  };
}

/**
 * The session account's training of one repertoire, for its page; null
 * when they do not train it. Whether they may train it now is the
 * snapshot's `paused`, which the domain decides (isTrainingPaused: a
 * paused assignment does not train, R-46). An assignment's `deadline`
 * gives its late estimate (R-317).
 */
export async function repertoireTraining(
  account: Account,
  repertoireId: string,
  deadline: string | null = null,
): Promise<RepertoireTraining | null> {
  const read = await readSnapshot(account, {
    kind: 'repertoire',
    repertoireId,
  });
  const entry = read?.snapshot.entries[0];
  if (read === undefined || entry === undefined) return null;
  const day = snapshotDay(read);
  const progress = progressOf(
    entry.repertoire.graph,
    trackedReviews(day),
    read.now,
  );
  return {
    ...standingsOf(progress),
    trainable: entry.repertoire.paused ? null : trainNow(entry, day, read.now),
    late: lateDeadline(day, repertoireId, deadline, read.now),
  };
}
