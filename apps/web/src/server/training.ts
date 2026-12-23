import 'server-only';
// What the training page starts from (S6 decision 1): the session
// account's snapshot as plain data the browser builds its queue and learn
// plan from. The page reads the database only through this loader, which
// starts from the session account: a value from the URL only narrows the
// scope, and the snapshot query checks it is a repertoire the player trains.
import {
  dayToPlain,
  reviewLimits,
  masteredShare,
  prepCheckItems,
  prepMeetings,
  progressOf,
  repertoireLearning,
  standingOf,
  todayRows,
  trackedReviews,
  trainingCounts,
  type LearnFocus,
  type RepertoireProgress,
  type TodayRow,
  type TrainingDay,
  type TrainingMode,
} from '@mychess/chess';
import {
  accountRepertoires,
  coachNotesOn,
  forkCoachNotesOn,
  type AccountRepertoire,
  trainingSnapshot,
  type TrainingScope,
  type TrainingSnapshot,
} from '@mychess/db';
import {
  todaySummary as summaryOf,
  type Account,
  type OwnCoachNote,
  type TodaySummary,
} from '@mychess/domain';
import { cache } from 'react';
import type { RepertoireTraining, TrainNow } from '../lib/repertoire-training';
import type { PrepScope } from '../lib/routes/training-query';
import type { PrepCheck, TrainingData } from '../lib/training-data';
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
 * A snapshot of the session account's training, what their real games say
 * of its moves (R-315) included, and the instant it was read at.
 */
interface SnapshotRead {
  readonly snapshot: TrainingSnapshot;
  readonly now: Date;
}

/** The session account's snapshot for `scope`, read now. */
async function readSnapshot(
  account: Account,
  scope: TrainingScope,
): Promise<SnapshotRead | undefined> {
  const now = new Date();
  const snapshot = await trainingSnapshot(getDb(), account.id, scope, now);
  return snapshot === undefined ? undefined : { snapshot, now };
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
const snapshotDay = (snapshot: TrainingSnapshot): TrainingDay => ({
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
  priority: snapshot.priority,
});

type SnapshotEntry = TrainingSnapshot['entries'][number];

/** A snapshot entry as plain data; an assigned one names its coach. */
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
    ...dayToPlain(snapshotDay(snapshot)),
    learnArrows: snapshot.settings.learnArrows,
    reviewBudget: snapshot.settings.reviewBudget,
    breakEvery: snapshot.settings.breakEvery,
    now,
  };
}

/**
 * A prep check's moves (R-326): the meeting points of `scope`'s entries
 * with the Player's repertoires of its side as they are now, then every
 * own move on a line through them, each once, in line order.
 */
function prepCheck(snapshot: TrainingSnapshot, scope: PrepScope): PrepCheck {
  const day = snapshotDay(snapshot);
  const meetings = prepMeetings(scope.entries, day.repertoires, scope.side);
  return {
    side: scope.side,
    items: prepCheckItems(day, scope.side, meetings),
  };
}

/** A prep check reads every repertoire the Player trains, own and assigned. */
const ALL: TrainingScope = { kind: 'all' };

/**
 * The session account's training data for `scope`, or undefined when the
 * scope names a repertoire they do not train (the page's 404). The coach
 * notes are read for their own repertoires only: an assigned one's are its
 * comments (R-102), named with its entry's coachName. A `focus` (R-206)
 * narrows what a learn session plans; one the repertoire does not have
 * plans nothing. A prep check (R-326) reads every repertoire and carries
 * its own moves.
 */
export async function loadTraining(
  account: Account,
  mode: TrainingMode,
  scope: TrainingScope | PrepScope,
  focus: LearnFocus | null = null,
): Promise<TrainingData | undefined> {
  const prep = scope.kind === 'prep' ? scope : null;
  const read = await readSnapshot(account, scope.kind === 'prep' ? ALL : scope);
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
    ...(prep === null ? {} : { prep: prepCheck(read.snapshot, prep) }),
  };
}

/**
 * The session account's every repertoire (accountRepertoires) and its
 * all-repertoire training snapshot, one db read, with its training day,
 * built once per request: Today's summary, the repertoire cards and the
 * shell's badge share the read and the day object, so chess works out its
 * learn outlook (each repertoire's learn plan) once for all of them.
 * `cache` matches arguments by identity, which holds: `getAccount`
 * (server/session.ts) is itself request-cached, so every caller in a
 * request passes the same Account object. A read only: Today's page
 * brings the player's games into training first (`syncGameTraining`).
 */
export const trainingDay = cache(async (account: Account): Promise<DayRead> => {
  const now = new Date();
  const read = await accountRepertoires(getDb(), account.id, now);
  return { ...read, now, day: snapshotDay(read.snapshot) };
});

/** Every repertoire the account has, its all-repertoire snapshot read and its training day. */
interface DayRead extends SnapshotRead {
  readonly repertoires: readonly AccountRepertoire[];
  readonly day: TrainingDay;
}

export type { TodaySummary } from '@mychess/domain';

/**
 * The session account's Today summary over every repertoire they train
 * (R-142, domain's todaySummary): every due move, not a session's worth,
 * and the variation the next repertoire that may learn one teaches today
 * (R-239, R-273).
 */
async function loadTodaySummary(account: Account): Promise<TodaySummary> {
  const { day, now, snapshot } = await trainingDay(account);
  return summaryOf(day, snapshot.settings, now);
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
  const day = snapshotDay(read.snapshot);
  const tracked = trackedReviews(day);
  const { graph } = entry.repertoire;
  return {
    ...standingsOf(progressOf(graph, tracked, read.now)),
    masteredShare: masteredShare(graph, tracked, read.now),
    trainable: entry.repertoire.paused ? null : trainNow(entry, day, read.now),
    late: lateDeadline(day, repertoireId, deadline, read.now),
  };
}
