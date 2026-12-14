/**
 * A training day's learn outlook (R-269 to R-273, R-145): each active
 * repertoire's learning, worked out once per day. Each repertoire learns
 * one variation at a time: the day's focus when it names the repertoire,
 * else its variation in progress, else its next variation in variation order
 * with untracked moves; whether it may be learned now is `variationStates`'s
 * (`variation-learning.ts`), and a session of it teaches the whole variation.
 * Each repertoire's variations are answered from one walk of its graph.
 *
 * What a learn session teaches, where learning starts, the next repertoire
 * (R-239, R-273), the variation one repertoire would learn and each of its
 * variations' answers are all reads of the one outlook, so the hero, Today's
 * rows, the repertoire page and the training screen agree.
 */
import { refuse } from '../result';
import { allowanceLeft, dailyLimit, type Allowance } from './allowance';
import {
  VARIATION_REFUSALS,
  variationStates,
  type VariationLearnState,
  type InProgressRefusal,
} from './variation-learning';
import type { ReviewPriority } from './game-priority';
import { learnPlan, type LearnFocus, type LearnLine } from './learn-plan';
import type { TrainingRepertoire } from './scope';

/**
 * What learning reads of a training day: the repertoires, the tracked keys,
 * the Allowance and the open variations, never how a key entered, the
 * Reviews nor the session size. A day is plain, unchanging data: its
 * outlook is kept by identity.
 */
export interface LearnDay {
  /** The repertoires in scope, in learn order (R-145), paused ones included. */
  readonly repertoires: readonly TrainingRepertoire[];
  /** Tracked keys: a Review exists, learn pass finished or skipped (R-181). */
  readonly tracked: ReadonlySet<string>;
  /**
   * The day's Allowance: the player's default and each repertoire's own
   * variations a day, and the variations each started so far today (R-269).
   */
  readonly allowance: Allowance;
  /** The open variation by repertoire id (R-270), as stored. */
  readonly openVariations: ReadonlyMap<string, string>;
  /** One variation to learn instead of the next in order (R-272). */
  readonly focus?: LearnFocus;
  /**
   * What the player's real games say (R-315): the variation whose
   * positions come up most is learned first; absent, the learn order.
   */
  readonly priority?: ReviewPriority;
}

/** Where learning stands: the learn mode's start states (decision 11). */
export type LearnStart =
  /** A variation may be learned now: something to drill. */
  | { readonly kind: 'drill' }
  /** Moves left but no variation may start today (R-269). */
  | { readonly kind: 'limitReached' }
  /**
   * The variation asked for waits: another variation is in progress (R-270);
   * the refusal names it.
   */
  | {
      readonly kind: 'variationInProgress';
      readonly refusal: InProgressRefusal;
    }
  /** Every move in scope learned, or nothing in scope. */
  | { readonly kind: 'nothingLeft' };

/** One repertoire's learning today, answered alone. */
interface RepertoireOutlook {
  readonly repertoireId: string;
  /** Some variation has untracked moves, whatever the Allowance; false when paused. */
  readonly movesLeft: boolean;
  /** The variation a session of it teaches (focus, else `toLearn`); null when none. */
  readonly variationId: string | null;
  /** Whether that variation may be learned now; null without one. */
  readonly decision: VariationLearnState | null;
  /** `variationStates` of each of its variations, by id; none when paused. */
  readonly states: ReadonlyMap<string, VariationLearnState>;
  /** The lines it would teach now: the variation's, when it may be learned. */
  readonly lines: readonly LearnLine[];
  /** How much that variation comes up in the player's games (R-315); 0 without one. */
  readonly weight: number;
}

/** The repertoire and variation a learn session teaches (R-239, R-273). */
export interface NextLearn {
  readonly repertoireId: string;
  readonly variationId: string;
}

/** A day's learning: each repertoire's, and the session's they decide. */
interface LearnOutlook {
  /** Each repertoire of the day, in learn order. */
  readonly repertoires: readonly RepertoireOutlook[];
  /**
   * What a learn session teaches: the focus's repertoire, else the first in
   * learn order with a variation it may learn (R-239, R-273), and that
   * variation; null when it teaches nothing.
   */
  readonly next: NextLearn | null;
  /** The lines a learn session teaches: the `next` variation's. */
  readonly lines: readonly LearnLine[];
  /** Where a learn session starts. */
  readonly start: LearnStart;
}

const NOTHING_LEFT: LearnStart = { kind: 'nothingLeft' };
const LIMIT_REACHED: LearnStart = { kind: 'limitReached' };
const NOTHING_NEW: VariationLearnState = refuse(VARIATION_REFUSALS.nothingNew);

/** The new moves in `lines`. */
export const newKeys = (lines: readonly LearnLine[]): string[] =>
  lines.flatMap((line) =>
    line.steps.filter((step) => step.kind === 'new').map((step) => step.key),
  );

/** A paused repertoire: it learns nothing (R-46). */
const pausedOutlook = (repertoireId: string): RepertoireOutlook => ({
  repertoireId,
  movesLeft: false,
  variationId: null,
  decision: null,
  states: new Map(),
  lines: [],
  weight: 0,
});

/** `repertoire`'s outlook on `day`, under the day's focus when it names it. */
function repertoireOutlook(
  day: LearnDay,
  repertoire: TrainingRepertoire,
): RepertoireOutlook {
  if (repertoire.paused) return pausedOutlook(repertoire.id);
  const { states, toLearn, weight } = variationStates({
    graph: repertoire.graph,
    repertoireId: repertoire.id,
    tracked: day.tracked,
    open: day.openVariations,
    startsLeft: allowanceLeft(day.allowance, repertoire.id),
    ...(day.priority === undefined ? {} : { priority: day.priority }),
  });
  const variationId = focusIn(day, repertoire.id) ?? toLearn;
  const base = { repertoireId: repertoire.id, movesLeft: toLearn !== null };
  if (variationId === null)
    return {
      ...base,
      variationId,
      decision: null,
      states,
      lines: [],
      weight: 0,
    };
  const decision = states.get(variationId) ?? NOTHING_NEW;
  return {
    ...base,
    variationId,
    decision,
    states,
    lines: decision.ok ? learnPlan(repertoire, day.tracked, variationId) : [],
    weight: weight(variationId),
  };
}

/** The variation the day's focus names in `repertoireId`, if it names it. */
const focusIn = (day: LearnDay, repertoireId: string): string | undefined =>
  day.focus?.repertoireId === repertoireId ? day.focus.variationId : undefined;

/** Where a learn session of one repertoire alone starts. */
function startOf(own: RepertoireOutlook): LearnStart {
  const { decision } = own;
  if (!own.movesLeft || decision === null) return NOTHING_LEFT;
  if (decision.ok) return { kind: 'drill' };
  switch (decision.refusal.reason) {
    case VARIATION_REFUSALS.inProgress:
      return { kind: 'variationInProgress', refusal: decision.refusal };
    case VARIATION_REFUSALS.noneLeftToday:
      return LIMIT_REACHED;
    case VARIATION_REFUSALS.nothingNew:
      return NOTHING_LEFT;
  }
}

/**
 * Of the repertoires that may learn, the one whose variation comes up most
 * in the player's games (R-315), the first in learn order among equals
 * (and so without games, R-239, R-273).
 */
function heaviestLearning(
  repertoires: readonly RepertoireOutlook[],
): RepertoireOutlook | undefined {
  let best: RepertoireOutlook | undefined;
  for (const r of repertoires) {
    if (r.lines.length === 0) continue;
    if (best === undefined || r.weight > best.weight) best = r;
  }
  return best;
}

/** The repertoire a session plans: the focus's, else the heaviest that may learn. */
const sessionOf = (
  day: LearnDay,
  repertoires: readonly RepertoireOutlook[],
): RepertoireOutlook | undefined =>
  day.focus === undefined
    ? heaviestLearning(repertoires)
    : repertoires.find((r) => r.repertoireId === day.focus?.repertoireId);

/**
 * Where a session starts: its repertoire's start. Unfocused without one,
 * limit reached when some repertoire has moves left but no variation to
 * start today, else nothing left; a focus on a repertoire the day does not
 * hold has nothing left.
 */
function sessionStart(
  day: LearnDay,
  session: RepertoireOutlook | undefined,
  repertoires: readonly RepertoireOutlook[],
): LearnStart {
  if (session !== undefined) return startOf(session);
  if (day.focus !== undefined) return NOTHING_LEFT;
  return repertoires.some((r) => startOf(r).kind === 'limitReached')
    ? LIMIT_REACHED
    : NOTHING_LEFT;
}

/** The session's repertoire and variation, when it teaches lines; else null. */
function nextOf(session: RepertoireOutlook | undefined): NextLearn | null {
  if (session === undefined || session.lines.length === 0) return null;
  const { repertoireId, variationId } = session;
  return variationId === null ? null : { repertoireId, variationId };
}

function outlookOf(day: LearnDay): LearnOutlook {
  const repertoires = day.repertoires.map((r) => repertoireOutlook(day, r));
  const session = sessionOf(day, repertoires);
  const lines = session?.lines ?? [];
  return {
    repertoires,
    next: nextOf(session),
    lines,
    start: sessionStart(day, session, repertoires),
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
 * What a learn session teaches: the first active repertoire, in learn
 * order (R-145), with a variation it may learn now, and that variation (R-273);
 * null when none has. An unscoped learn session teaches it alone (R-239).
 * With a focus, the focus's repertoire and variation when it may be learned.
 */
export const nextLearn = (day: LearnDay): NextLearn | null =>
  learnOutlook(day).next;

/**
 * The lines a learn session teaches (R-269): the whole variation the next
 * repertoire in learn order learns (R-239, R-273), or the day's focus
 * (R-272) when it may be learned.
 */
export const learnLines = (day: LearnDay): readonly LearnLine[] =>
  learnOutlook(day).lines;

/** The new moves a learn session would teach now: none when no variation may be learned. */
export const toLearnCount = (day: LearnDay): number =>
  newKeys(learnLines(day)).length;

/**
 * Where learning stands (decision 11): a variation to drill, no variation left
 * to start today (R-269), the variation asked for waiting on another in
 * progress (R-270), or nothing left; in the focus only, when the day has
 * one (R-272).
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
 * One repertoire's learning today, every part from its one outlook so
 * they agree: Today's row, the repertoire page's limit line and each of
 * its variations' Learn variation.
 */
export interface RepertoireLearning {
  /**
   * Where a learn session of it alone starts, in the day's focus when it
   * names it; nothing left when paused or not held.
   */
  readonly start: LearnStart;
  /**
   * The variation a session of it alone teaches (R-273): the day's focus when
   * it names it, else its variation in progress, else its next with
   * untracked moves; null when none, paused or not held.
   */
  readonly variationId: string | null;
  /**
   * Each of its variations with whether it may be learned now (R-270,
   * R-275), by id; empty when paused or not held.
   */
  readonly learnStates: Readonly<Record<string, VariationLearnState>>;
  /** Its variations a day (R-238, R-269), for the line that says the limit. */
  readonly variationsPerDay: number;
  /**
   * Its variations for today are used while moves are left (decision 11):
   * `start` is limit reached. Then each variation with new moves is refused
   * for the day's limit, so the limit line speaks for all of them.
   */
  readonly limitReached: boolean;
}

/** A variation with untracked moves that is not the one in progress. */
const notStarted = (state: VariationLearnState): boolean =>
  state.ok
    ? state.value.kind === 'start'
    : state.refusal.reason !== VARIATION_REFUSALS.nothingNew;

/**
 * The variations of `repertoireId` not yet started on `day` (R-317): those
 * with untracked moves, the one in progress left out; none when paused or
 * not held.
 */
export const variationsToStart = (
  day: LearnDay,
  repertoireId: string,
): number =>
  [...(ownOutlook(day, repertoireId)?.states.values() ?? [])].filter(notStarted)
    .length;

/** `repertoireId`'s learning on `day`, from its one outlook. */
export function repertoireLearning(
  day: LearnDay,
  repertoireId: string,
): RepertoireLearning {
  const own = ownOutlook(day, repertoireId);
  const start = own === undefined ? NOTHING_LEFT : startOf(own);
  return {
    start,
    variationId: own?.variationId ?? null,
    learnStates: Object.fromEntries(own?.states ?? []),
    variationsPerDay: dailyLimit(day.allowance, repertoireId),
    limitReached: start.kind === 'limitReached',
  };
}
