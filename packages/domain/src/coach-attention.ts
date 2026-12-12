/**
 * What the coach dashboard says of one player (R-229, R-231): the most
 * urgent reason they need attention, or none, and their summary line.
 * Pure: the reads give each repertoire's Coach view (R-151, R-155). Days
 * count in Europe/Vilnius, as overdue does.
 */
import { percentLearned, type ProgressCounts } from '@mychess/chess';
import { daysBetween, noonOf, vilniusDay } from './calendar';
import type { CoachViewStatus, CoachView } from './coach-view';
import { byDeadline } from './deadline';
import { byNameAndId, type NameAndId } from './name-order';

/** A deadline this many Vilnius days away or fewer is near. */
export const NEAR_DEADLINE_DAYS = 3;
/** Under this share learned, a near deadline needs attention. */
export const NEAR_DEADLINE_PERCENT = 80;
/** This many due moves or more is a pile-up. */
export const DUE_PILE = 30;
/** This many Vilnius days without training is idle. */
export const IDLE_DAYS = 7;

/** What the rules read of a Coach view. */
interface CoachViewFacts {
  readonly name: string;
  /** An assignment's status; null for a share. */
  readonly status: CoachViewStatus | null;
  /** Its counts where granted; null for a forked assignment (R-155). */
  readonly counts: ProgressCounts | null;
}

const factsOf = ({ repertoire, status, view }: CoachView): CoachViewFacts => ({
  name: repertoire.name,
  status,
  counts: view.kind === 'granted' ? view.standing.counts : null,
});

export interface AttentionInput {
  /** The Coach views of the player, as the player page reads them. */
  readonly views: readonly CoachView[];
  /** The last training on what the coach may see (R-154), or never. */
  readonly lastTrained: Date | null;
  /** When the coach and the player were linked: idle counts from here. */
  readonly linkedAt: Date;
}

export type Attention =
  | {
      readonly kind: 'overdue';
      readonly repertoires: readonly string[];
      readonly days: number;
    }
  | {
      readonly kind: 'deadlineNear';
      readonly repertoire: string;
      readonly days: number;
      readonly percent: number;
    }
  | { readonly kind: 'duePile'; readonly due: number }
  | {
      readonly kind: 'idle';
      readonly days: number;
      /** Counted from the last training, or from the link when never trained. */
      readonly since: 'training' | 'link';
    };

/** A live (not forked) assignment's view. */
interface LiveView extends CoachViewFacts {
  readonly status: CoachViewStatus;
}

/** One repertoire's distance to its deadline, for the near and overdue reasons. */
interface DatedView {
  readonly name: string;
  readonly days: number;
}

/**
 * Whole Vilnius days from `today` to `deadline` (both `YYYY-MM-DD`),
 * negative when past, and whether that is near: from today up to
 * NEAR_DEADLINE_DAYS ahead. A passed deadline is never near (R-229, R-231).
 */
export function deadlineNearness(
  deadline: string,
  today: string,
): { readonly days: number; readonly near: boolean } {
  const days = daysBetween(noonOf(today), noonOf(deadline));
  return { days, near: days >= 0 && days <= NEAR_DEADLINE_DAYS };
}

const live = (views: readonly CoachViewFacts[]): LiveView[] =>
  views.flatMap((view) =>
    view.status !== null && !view.status.forked
      ? [{ ...view, status: view.status }]
      : [],
  );

/** Views whose counts may be summed: shares and live assignments (R-155). */
const visible = (views: readonly CoachViewFacts[]): CoachViewFacts[] =>
  views.filter((view) => !view.status?.forked);

function overdueOf(view: LiveView, now: Date): DatedView[] {
  const { overdue, deadline } = view.status;
  return overdue && deadline !== null
    ? [{ name: view.name, days: daysBetween(noonOf(deadline), now) }]
    : [];
}

function overdue(
  views: readonly CoachViewFacts[],
  now: Date,
): Attention | null {
  const late = live(views).flatMap((view) => overdueOf(view, now));
  if (late.length === 0) return null;
  return {
    kind: 'overdue',
    repertoires: late.map((view) => view.name),
    days: Math.max(...late.map((view) => view.days)),
  };
}

function nearOf(
  view: LiveView,
  now: Date,
): (DatedView & { readonly percent: number })[] {
  const { done, deadline } = view.status;
  if (done || deadline === null || view.counts === null) return [];
  const percent = percentLearned(view.counts);
  const { days, near } = deadlineNearness(deadline, vilniusDay(now));
  return percent !== null && near && percent < NEAR_DEADLINE_PERCENT
    ? [{ name: view.name, days, percent }]
    : [];
}

function deadlineNear(
  views: readonly CoachViewFacts[],
  now: Date,
): Attention | null {
  const [nearest] = live(views)
    .flatMap((view) => nearOf(view, now))
    .toSorted((a, b) => a.days - b.days);
  return nearest === undefined
    ? null
    : {
        kind: 'deadlineNear',
        repertoire: nearest.name,
        days: nearest.days,
        percent: nearest.percent,
      };
}

function duePile(views: readonly CoachViewFacts[]): Attention | null {
  const due = visible(views).reduce(
    (sum, view) => sum + (view.counts?.due ?? 0),
    0,
  );
  return due >= DUE_PILE ? { kind: 'duePile', due } : null;
}

function idle(
  views: readonly CoachViewFacts[],
  { lastTrained, linkedAt }: AttentionInput,
  now: Date,
): Attention | null {
  const unfinished = live(views).some(
    (view) => !view.status.done && !view.status.paused,
  );
  if (!unfinished) return null;
  const days = daysBetween(lastTrained ?? linkedAt, now);
  const since = lastTrained === null ? 'link' : 'training';
  return days >= IDLE_DAYS ? { kind: 'idle', days, since } : null;
}

/** The most urgent reason the player needs attention (R-229), or null. */
export function attentionOf(
  input: AttentionInput,
  now: Date,
): Attention | null {
  const views = input.views.map(factsOf);
  return (
    overdue(views, now) ??
    deadlineNear(views, now) ??
    duePile(views) ??
    idle(views, input, now)
  );
}

/** The reasons, most urgent first (R-229). */
export const ATTENTION_ORDER = [
  'overdue',
  'deadlineNear',
  'duePile',
  'idle',
] as const satisfies readonly Attention['kind'][];

const rank = (reason: Attention): number =>
  ATTENTION_ORDER.indexOf(reason.kind);

/** What a Needs attention card is ordered by: its reason, name and id. */
export type AttentionKey = NameAndId & { readonly reason: Attention };

/**
 * The order of the Needs attention cards (R-229): most urgent reason first,
 * then by name in the one name order (R-160). `key` says where a card
 * keeps its reason, name and id.
 */
export const byAttention =
  <T>(key: (one: T) => AttentionKey) =>
  (a: T, b: T): number => {
    const x = key(a);
    const y = key(b);
    return rank(x.reason) - rank(y.reason) || byNameAndId(x, y);
  };

/** An assignment as a group lists it: its repertoire and deadline. */
export interface DatedAssignment {
  readonly repertoireName: string;
  /** `YYYY-MM-DD`; null for none. */
  readonly deadline: string | null;
}

/**
 * The assignment a one-line summary names (a group's meta line): the
 * earliest deadline, a passed one too, then by repertoire name; one
 * without a deadline only when none has one.
 */
export function nearestAssignment<T extends DatedAssignment>(
  assignments: readonly T[],
): T | undefined {
  return assignments.toSorted(
    (a, b) =>
      byDeadline(a.deadline, b.deadline) ||
      a.repertoireName.localeCompare(b.repertoireName, 'en'),
  )[0];
}

/** A player's line on the dashboard (R-231). */
export interface PlayerSummary {
  /** Summed over every view with counts; null when none has any. */
  readonly counts: ProgressCounts | null;
  /** The earliest deadline of a live assignment not done. */
  readonly nextDeadline: string | null;
  /** There is a live assignment and every one is done. */
  readonly allDone: boolean;
  /** Some live assignment is overdue; a forked one never is (R-155). */
  readonly overdue: boolean;
}

const add = (a: ProgressCounts, b: ProgressCounts): ProgressCounts => ({
  notStarted: a.notStarted + b.notStarted,
  skipped: a.skipped + b.skipped,
  due: a.due + b.due,
  learned: a.learned + b.learned,
});

const openDeadline = (view: LiveView): string[] =>
  view.status.done || view.status.deadline === null
    ? []
    : [view.status.deadline];

/** The player's line (R-231) over their Coach views. */
export function playerSummary(views: readonly CoachView[]): PlayerSummary {
  const facts = views.map(factsOf);
  const [first, ...rest] = visible(facts).flatMap((view) =>
    view.counts === null ? [] : [view.counts],
  );
  const assignments = live(facts);
  const [nextDeadline] = assignments.flatMap(openDeadline).toSorted();
  return {
    counts: first === undefined ? null : rest.reduce(add, first),
    nextDeadline: nextDeadline ?? null,
    allDone:
      assignments.length > 0 && assignments.every((view) => view.status.done),
    overdue: assignments.some((view) => view.status.overdue),
  };
}
