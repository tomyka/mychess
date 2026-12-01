// The learn drill's state between the player's moves: the plan's lines, one
// after another, each in chess's learn session (its arrows round, then its
// blind round, R-144), the moves learned here with the Reviews they start
// (so the done summary shows them before the server has every result), and
// what the board shows meanwhile (a flash, a right move held, a move played
// for the player sliding in). Every rule is chess's; this only keeps their answers and
// draws them.
import {
  advanceLearn,
  autoplaying,
  currentLearnStep,
  followsAnswer,
  inLeadIn,
  newKeys,
  startLearnSession,
  startReview,
  type BoardMove,
  type LearnLine,
  type LearnPlanStep,
  type LearnSessionOptions,
  type LearnSessionState,
  type LearnTransition,
  type RepertoireMove,
  type ReviewState,
} from '@mychess/chess';
import { answerMarks, startCore, type DrillCore } from './drill-core';
import {
  drillFrame,
  lineEnd,
  type Asked,
  type DrillFrame,
} from './drill-frame';

/**
 * The learn drill's state; its `reviews` have one started for each key
 * learned here.
 */
export interface LearnDrillState extends DrillCore {
  readonly lines: readonly LearnLine[];
  /** The line being learned: an index into `lines`. */
  readonly at: number;
  /** That line's learn session; null when the plan has no line. */
  readonly session: LearnSessionState | null;
  /** How each line's session starts (R-205): with its arrows round or blind. */
  readonly options: LearnSessionOptions;
  /**
   * With arrows off, the new move just answered right without its arrow,
   * while it is held: its Coach note shows now, as after a review's answer
   * (lead answer 3, R-174).
   */
  readonly answered: RepertoireMove | null;
  /**
   * After a right move, the plies on the board while its flash shows: the
   * session has moved on, the board waits.
   */
  readonly hold: number | null;
  /** The last move was wrong (cleared by a right one). */
  readonly wrong: boolean;
  /** The keys learned on this page, every session's, in order. */
  readonly learned: readonly string[];
}

/** A drill over `lines`, from the player's `reviews`, learned as `options` says. */
export function startLearnDrill(
  lines: readonly LearnLine[],
  reviews: ReadonlyMap<string, ReviewState>,
  options: LearnSessionOptions,
): LearnDrillState {
  const [first] = lines;
  return {
    ...startCore(reviews),
    lines,
    at: 0,
    session: first === undefined ? null : startLearnSession(first, options),
    options,
    answered: null,
    hold: null,
    wrong: false,
    learned: [],
  };
}

/** The step the session waits on, unless the board holds a right move. */
const waitingOn = (s: LearnDrillState): LearnPlanStep | undefined =>
  s.session === null || s.hold !== null || s.session.done
    ? undefined
    : currentLearnStep(s.session);

export const isDone = (s: LearnDrillState): boolean =>
  s.session === null || (s.session.done && s.hold === null);

/**
 * A move played for the player is on the board, sliding in (the opponent's,
 * or one of the lead-in's, R-282): no move is taken yet.
 */
export const moveSliding = (s: LearnDrillState): boolean =>
  s.session !== null && waitingOn(s) !== undefined && autoplaying(s.session);

/** A move of the line's lead-in is sliding in (R-282): nothing is asked. */
export const leadingIn = (s: LearnDrillState): boolean =>
  s.session !== null && moveSliding(s) && inLeadIn(s.session);

/**
 * After a right move, the opponent's reply slides in: the answer still
 * stands until the next move is asked (UX sign-off). At a line's start, and
 * through its lead-in, nothing was answered yet.
 */
export const answeredAwaitingReply = (s: LearnDrillState): boolean =>
  s.session !== null && moveSliding(s) && followsAnswer(s.session);

/** Is the player asked a move, no move sliding in? */
function asking(s: LearnDrillState): boolean {
  return waitingOn(s) !== undefined && !moveSliding(s);
}

/** The step the player is asked, if any: for the panel's words. */
export const askedStep = (s: LearnDrillState): LearnPlanStep | undefined =>
  asking(s) ? waitingOn(s) : undefined;

/**
 * The move whose Coach note shows now (R-174): the one the arrow teaches,
 * or with arrows off the new move just answered right blind (lead answer
 * 3). A blind ask shows none before its answer, so the note gives nothing
 * away.
 */
export const taughtMove = (s: LearnDrillState): RepertoireMove | undefined =>
  s.session?.arrow === true ? askedStep(s)?.move : (s.answered ?? undefined);

/**
 * The move `s` asks, when it is a new move asked blind with arrows off and
 * the answer was right: the move whose note shows after the answer. Else null.
 */
function answeredBlind(
  s: LearnDrillState,
  correct: boolean,
): RepertoireMove | null {
  const step = askedStep(s);
  const blindNew =
    !s.options.arrows && s.session?.arrow === false && step?.kind === 'new';
  return correct && blindNew ? step.move : null;
}

/** How many of the line's moves the board shows. */
function plies(s: LearnDrillState): number {
  if (s.session === null) return 0;
  if (s.hold !== null) return s.hold;
  if (s.session.done) return s.session.line.steps.length;
  return s.session.index + (moveSliding(s) ? 1 : 0);
}

/** The moves on the board: the line so far. */
export function playedMoves(s: LearnDrillState): readonly RepertoireMove[] {
  const steps = s.session?.line.steps ?? [];
  return steps.slice(0, plies(s)).map((step) => step.move);
}

/** The position on the board, as a position key. */
/** The position on the board, and the move that led to it. */
const shownEnd = (s: LearnDrillState): Pick<Asked, 'key' | 'last'> =>
  lineEnd(playedMoves(s), s.session?.line.rootKey);

/** The position on the board, as a position key. */
export const shownKey = (s: LearnDrillState): string => shownEnd(s).key;

/** `learned` and `reviews` with `key` learned at `now`. */
function learnedAt(
  s: LearnDrillState,
  key: string,
  now: Date,
): Pick<LearnDrillState, 'learned' | 'reviews'> {
  return {
    learned: [...s.learned, key],
    reviews: new Map(s.reviews).set(key, startReview(key, now)),
  };
}

/**
 * After the player's `move`: right, it is held and flashes; wrong, it is
 * held for its flash, then goes back (#381).
 */
export function afterPlay(
  s: LearnDrillState,
  move: BoardMove,
  played: LearnTransition,
  now: Date,
): LearnDrillState {
  const index = s.session?.index ?? 0;
  const { correct, emit } = played;
  return {
    ...s,
    ...(emit === null ? {} : learnedAt(s, emit.key, now)),
    answered: answeredBlind(s, correct),
    session: played.state,
    hold: correct ? index + 1 : null,
    wrong: !correct,
    ...answerMarks(s, shownKey(s), move, correct),
  };
}

/** After the right move's flash: the session's next step, or the next line. */
export function released(s: LearnDrillState): LearnDrillState {
  const next = s.lines[s.at + 1];
  const ended = s.session?.done === true && next !== undefined;
  return {
    ...s,
    hold: null,
    flash: null,
    answered: null,
    ...(ended
      ? { at: s.at + 1, session: startLearnSession(next, s.options) }
      : {}),
  };
}

/** After a move played for the player slid in: the next step. */
export const advanced = (s: LearnDrillState): LearnDrillState =>
  s.session === null ? s : { ...s, session: advanceLearn(s.session) };

/** The new moves the plan teaches, and how many of them are learned. */
export function learnCounts(s: LearnDrillState): {
  readonly done: number;
  readonly total: number;
} {
  const planned = newKeys(s.lines);
  const learned = new Set(s.learned);
  return {
    done: planned.filter((key) => learned.has(key)).length,
    total: planned.length,
  };
}

/**
 * What the drill asks: the arrow of the move asked, while the session
 * shows it (R-144, R-55). The board waits while a move played for the
 * player slides in.
 */
function askedOf(s: LearnDrillState): Asked {
  const asked = askedStep(s)?.move.uci;
  return {
    repertoireId: s.session?.line.repertoireId,
    variationId: s.session?.line.variationId,
    ...shownEnd(s),
    playable: asking(s),
    arrow: s.session?.arrow === true ? asked : undefined,
  };
}

/** What the drill shows now, a wrong move held in place of the asked position (#381). */
export const frameOf = (s: LearnDrillState): DrillFrame =>
  drillFrame(askedOf(s), s);
