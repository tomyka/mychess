import 'server-only';
// What the training page starts from (S6 decision 1): the session
// account's snapshot as plain data the browser builds its queue and learn
// plan from. The page reads the database only through this loader, which
// starts from the session account: a value from the URL only narrows the
// scope, and the snapshot query checks it is a repertoire the player trains.
import {
  allowanceOf,
  chapterLearnStates,
  dailyLimit,
  learnChapterOf,
  nextDue,
  nextLearnRepertoire,
  progressOf,
  repertoireLearn,
  standingOf,
  todayRows,
  trackedReviews,
  trainingCounts,
  type ChapterLearnState,
  type LearnFocus,
  type RepertoireProgress,
  type Standing,
  type TodayRow,
  type TrainingCounts,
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
  SECONDS_PER_REVIEW,
  type Account,
  type OwnCoachNote,
} from '@mychess/domain';
import { cache } from 'react';
import { encodeDay } from '../lib/day-codec';
import type { TrainingData } from '../lib/training-data';
import { chapterTitlesOf } from './chapter-names';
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

/** A snapshot of the session account's training, and the instant it was read at. */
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
 * server reads a snapshot into a day. The page gets it through the codec
 * (lib/day-codec.ts), so the browser decodes this same day. Its limits are
 * the player's session size (R-62); its Allowance the player's chapters a
 * day, each repertoire's own number (R-238) and the chapters each
 * repertoire started today (R-269); its open chapters
 * the stored ones (R-270).
 */
const snapshotDay = (snapshot: TrainingSnapshot): TrainingDay => ({
  repertoires: snapshot.entries.map(({ repertoire }) => ({
    id: repertoire.id,
    graph: repertoire.graph,
    active: repertoire.active,
  })),
  reviews: snapshot.reviews,
  tracked: snapshot.tracked,
  knownWithoutLearning: snapshot.knownWithoutLearning,
  allowance: allowanceOf({
    chaptersPerDay: snapshot.settings.chaptersPerDay,
    own: snapshot.chaptersPerDayOf,
    started: snapshot.startedToday,
  }),
  openChapters: snapshot.openChapters,
  limits: { reviews: snapshot.settings.sessionSize },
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
    active: repertoire.active,
    graph: repertoire.graph,
    chapterTitles: chapterTitlesOf(repertoire.graph),
  };
  if (entry.kind === 'own') return { ...base, kind: 'own' };
  if (entry.coachName === null)
    throw new Error('an assigned training entry names its coach');
  return { ...base, kind: 'assigned', coachName: entry.coachName };
}

/** A snapshot as the plain data the browser gets, for `mode`. */
function snapshotData(
  { snapshot, now }: SnapshotRead,
  mode: TrainingMode,
): SnapshotData {
  return {
    mode,
    entries: snapshot.entries.map(dataEntry),
    others: snapshot.others.map(({ id, name, side, graph }) => ({
      id,
      name,
      side,
      graph,
    })),
    ...encodeDay(snapshotDay(snapshot)),
    learnArrows: snapshot.settings.learnArrows,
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
  const read = await accountRepertoires(getDb(), account.id, now);
  return { ...read, now, day: snapshotDay(read.snapshot) };
});

/** Every repertoire the account has, its all-repertoire snapshot read and its training day. */
interface DayRead extends SnapshotRead {
  readonly repertoires: readonly AccountRepertoire[];
  readonly day: TrainingDay;
}

/** Today's summary (U1-M1-3): what is due and to learn, before starting. */
export interface TodaySummary extends TrainingCounts {
  /** The estimated minutes the due moves take, rounded up. */
  readonly minutes: number;
  /** The earliest Review due after now, or null. */
  readonly nextDue: Date | null;
  /** The repertoire the hero's Learn teaches (R-239, R-273), or null when none may learn. */
  readonly learnRepertoireId: string | null;
  /** The chapter of it the hero's Learn teaches (R-273), or null with no repertoire. */
  readonly learnChapterId: string | null;
}

/**
 * The session account's Today summary over every repertoire they train
 * (R-142): every due move, not a session's worth, and the chapter the next
 * repertoire that may learn one teaches today, with its new moves and that
 * repertoire (R-239, R-273). Cheap enough for the shell's badge on every
 * page: it computes no rows.
 */
async function loadTodaySummary(account: Account): Promise<TodaySummary> {
  const { day, now } = await trainingDay(account);
  const counts = trainingCounts(day, now);
  const learnRepertoireId = nextLearnRepertoire(day);
  return {
    ...counts,
    minutes: Math.ceil((counts.due * SECONDS_PER_REVIEW) / 60),
    nextDue: nextDue(day, now),
    learnRepertoireId,
    learnChapterId:
      learnRepertoireId === null
        ? null
        : learnChapterOf(day, learnRepertoireId),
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

/** The trainable part of `entry` on `day` as of `now`. */
function trainNow(entry: SnapshotEntry, day: TrainingDay, now: Date): TrainNow {
  const { id } = entry.repertoire;
  return {
    repertoireId: id,
    counts: trainingCounts(day, now),
    learnStates: chapterLearnStates(day, id),
    chaptersPerDay: dailyLimit(day.allowance, id),
    limitReached: repertoireLearn(day, id).kind === 'limitReached',
  };
}

/** The standing of a repertoire's `progress` and of each of its chapters. */
function standingsOf(
  progress: RepertoireProgress,
): Pick<RepertoireTraining, 'standing' | 'chapters'> {
  return {
    standing: standingOf(progress),
    chapters: Object.fromEntries(
      progress.chapters.map((chapter) => [
        chapter.chapter.id,
        standingOf(chapter),
      ]),
    ),
  };
}

/**
 * The session account's training of one repertoire, for its page; null
 * when they do not train it. Whether they may train it now is the
 * snapshot's `active`, which the domain decides (isTrainingActive: a
 * paused assignment is not, R-46).
 */
export async function repertoireTraining(
  account: Account,
  repertoireId: string,
): Promise<RepertoireTraining | null> {
  const read = await readSnapshot(account, {
    kind: 'repertoire',
    repertoireId,
  });
  const entry = read?.snapshot.entries[0];
  if (read === undefined || entry === undefined) return null;
  const day = snapshotDay(read.snapshot);
  const progress = progressOf(
    entry.repertoire.graph,
    trackedReviews(day),
    read.now,
  );
  return {
    ...standingsOf(progress),
    trainable: entry.repertoire.active ? trainNow(entry, day, read.now) : null,
  };
}
