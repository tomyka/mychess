/**
 * A training day's learn outlook (R-144, R-145, R-206, R-238, R-239): each
 * active repertoire's learning, worked out once per day. Each repertoire is
 * planned alone, in learn order: whether it has moves left to learn, and
 * the lines it would teach within its Allowance left today. A focus (R-206)
 * plans its own repertoire's chapter or line only; the others are planned
 * as their own page would plan them.
 *
 * What a learn session teaches, where learning starts, the next repertoire
 * (R-239) and whether one repertoire can learn are all reads of the one
 * outlook, so the hero, Today's rows and the training screen agree.
 */
import { allowanceLeft, type Allowance } from './allowance';
import {
  learnPlan,
  type LearnFocus,
  type LearnLine,
  type LearnPlanStep,
} from './learn-plan';
import type { TrainingRepertoire } from './scope';

/**
 * What learning reads of a training day: the repertoires, the tracked keys
 * and the Allowance, never how a key entered, the Reviews nor the session
 * size. A day is plain, unchanging data: its outlook is kept by identity.
 */
export interface LearnDay {
  /** The repertoires in scope, in learn order (R-145), paused ones included. */
  readonly repertoires: readonly TrainingRepertoire[];
  /** Tracked keys: a Review exists, learn pass finished or skipped (R-181). */
  readonly tracked: ReadonlySet<string>;
  /**
   * The day's Allowance: the player's default and each repertoire's own
   * new moves a day, and the moves each repertoire taught so far today
   * (R-146, R-147, R-238).
   */
  readonly allowance: Allowance;
  /** One chapter or line to learn instead of the learn order (R-206). */
  readonly focus?: LearnFocus;
}

/** Where learning stands: the learn mode's start states (decision 11). */
export type LearnStart =
  /** Moves left and allowed: something to drill. */
  | { readonly kind: 'drill' }
  /** Moves left but none allowed today (R-146, R-238). */
  | { readonly kind: 'limitReached' }
  /** Every move in scope learned, or nothing in scope. */
  | { readonly kind: 'nothingLeft' };

/** One repertoire's learning today, planned alone. */
interface RepertoireOutlook {
  readonly repertoireId: string;
  /** Moves left to learn, whatever the Allowance: its plan without a limit is not empty. */
  readonly movesLeft: boolean;
  /** The lines it would teach now, within its Allowance left (R-238). */
  readonly lines: readonly LearnLine[];
}

/** A day's learning: each repertoire's, and the session's they decide. */
interface LearnOutlook {
  /** Each repertoire of the day, in learn order. */
  readonly repertoires: readonly RepertoireOutlook[];
  /**
   * The repertoire a learn session teaches: the focus's, else the first in
   * learn order with moves allowed (R-239); null when it teaches nothing.
   */
  readonly next: string | null;
  /** The lines a learn session teaches: the `next` repertoire's. */
  readonly lines: readonly LearnLine[];
  /** Where a learn session starts. */
  readonly start: LearnStart;
}

const NOTHING_LEFT: LearnStart = { kind: 'nothingLeft' };

function startOf(movesLeft: boolean, allowed: boolean): LearnStart {
  if (!movesLeft) return NOTHING_LEFT;
  return allowed ? { kind: 'drill' } : { kind: 'limitReached' };
}

/** The new moves in `lines`. */
export const newKeys = (lines: readonly LearnLine[]): string[] =>
  lines.flatMap((line) =>
    line.steps.filter((step) => step.kind === 'new').map((step) => step.key),
  );

/** `line` teaching its first `left` new moves only, up to the last of them. */
function cutLine(line: LearnLine, left: number): LearnLine {
  let taught = 0;
  const steps = line.steps.map((step): LearnPlanStep => {
    if (step.kind !== 'new') return step;
    taught += 1;
    return taught <= left ? step : { ...step, kind: 'known' };
  });
  const last = steps.findLastIndex((step) => step.kind === 'new');
  return { ...line, steps: steps.slice(0, last + 1) };
}

/**
 * A plan of one repertoire without a limit, cut at `limit` new moves: what
 * `learnPlan` gives with that limit, without walking its chapters again.
 */
function withinLimit(plan: readonly LearnLine[], limit: number): LearnLine[] {
  const cut: LearnLine[] = [];
  let left = limit;
  for (const line of plan) {
    if (left <= 0) break;
    cut.push(cutLine(line, left));
    left -= newKeys([line]).length;
  }
  return cut;
}

/** `repertoire`'s outlook on `day`, under the day's focus when it names it. */
function repertoireOutlook(
  day: LearnDay,
  repertoire: TrainingRepertoire,
): RepertoireOutlook {
  const focus =
    day.focus?.repertoireId === repertoire.id ? day.focus : undefined;
  const plan = learnPlan(
    [repertoire],
    day.tracked,
    () => Number.POSITIVE_INFINITY,
    focus,
  );
  return {
    repertoireId: repertoire.id,
    movesLeft: plan.length > 0,
    lines: withinLimit(plan, allowanceLeft(day.allowance, repertoire.id)),
  };
}

/** The repertoire a session plans: the focus's, else the first allowed. */
const sessionOf = (
  day: LearnDay,
  repertoires: readonly RepertoireOutlook[],
): RepertoireOutlook | undefined =>
  day.focus === undefined
    ? repertoires.find((r) => r.lines.length > 0)
    : repertoires.find((r) => r.repertoireId === day.focus?.repertoireId);

function outlookOf(day: LearnDay): LearnOutlook {
  const repertoires = day.repertoires.map((r) => repertoireOutlook(day, r));
  const session = sessionOf(day, repertoires);
  const lines = session?.lines ?? [];
  const movesLeft =
    day.focus === undefined
      ? repertoires.some((r) => r.movesLeft)
      : session?.movesLeft === true;
  return {
    repertoires,
    next: lines.length > 0 ? (session?.repertoireId ?? null) : null,
    lines,
    start: startOf(movesLeft, lines.length > 0),
  };
}

const outlooks = new WeakMap<LearnDay, LearnOutlook>();

/** The learn outlook of `day`, worked out once per day object. */
export function learnOutlook(day: LearnDay): LearnOutlook {
  const known = outlooks.get(day);
  if (known !== undefined) return known;
  const outlook = outlookOf(day);
  outlooks.set(day, outlook);
  return outlook;
}

/**
 * The first active repertoire, in learn order (R-145), with moves left to
 * learn and allowed today; null when none is. An unscoped learn session
 * teaches it alone (R-239). With a focus, the focus's repertoire when it
 * has moves allowed.
 */
export const nextLearnRepertoire = (day: LearnDay): string | null =>
  learnOutlook(day).next;

/**
 * The lines a learn session teaches (R-144, R-145): the next repertoire's
 * in learn order (R-239), or only the day's focus (R-206), within its
 * repertoire's allowance left today (R-238).
 */
export const learnLines = (day: LearnDay): readonly LearnLine[] =>
  learnOutlook(day).lines;

/** The new moves a learn session would teach now: none once the allowance is used. */
export const toLearnCount = (day: LearnDay): number =>
  newKeys(learnLines(day)).length;

/**
 * Where learning stands (decision 11): moves left and allowed in some
 * repertoire, moves left but each such repertoire's allowance used today
 * (R-238), or nothing left; in the focus only, when the day has one (R-206).
 */
export const learnStart = (day: LearnDay): LearnStart =>
  learnOutlook(day).start;

/** One repertoire's outlook on `day`; undefined when the day does not hold it. */
const ownOutlook = (
  day: LearnDay,
  repertoireId: string,
): RepertoireOutlook | undefined =>
  learnOutlook(day).repertoires.find((r) => r.repertoireId === repertoireId);

/**
 * Where learning one repertoire alone stands today: moves left and
 * allowed, the allowance used, or nothing left; in the day's focus when it
 * names this repertoire. A paused repertoire, or one the day does not hold,
 * has nothing left.
 */
export function repertoireLearn(
  day: LearnDay,
  repertoireId: string,
): LearnStart {
  const own = ownOutlook(day, repertoireId);
  return own === undefined
    ? NOTHING_LEFT
    : startOf(own.movesLeft, own.lines.length > 0);
}

/**
 * The new moves a learn session of `repertoireId` alone teaches now: its
 * lines within its allowance left today (R-238); 0 for a paused or unknown
 * repertoire. The count Learn N new shows (R-243).
 */
export function repertoireToLearn(day: LearnDay, repertoireId: string): number {
  const own = ownOutlook(day, repertoireId);
  return own === undefined ? 0 : newKeys(own.lines).length;
}
