/**
 * The learn session (R-144, R-55): one LearnLine played twice from its start,
 * the line's learn pass; with the player's arrows setting off (R-205), once,
 * blind. In the `arrows` round each new move shows its arrow;
 * in the `blind` round it is asked without one. A new move runs its learn
 * pass (`learnStep`) and is emitted once learned, so the caller records it. A
 * known move is played for context, never graded and shown without an arrow;
 * a wrong move on it shows its arrow until the right one is played. Before a
 * line's first new move, though, the player's known moves are not played by
 * the player: the line's start is set up on the board and only its last
 * `LEAD_OWN_MOVES` known moves, with the opponent's replies, are autoplayed
 * as the lead-in (R-282). The browser drives it; it holds no clock of its own.
 */
import type { LearnLine, LearnPlanStep } from './learn-plan';
import { askLearn, learnStep, startLearn, type LearnState } from './learn';

/** The two rounds of a line's learn pass: with arrows, then blind. */
export type LearnRound = 'arrows' | 'blind';

/** How many of the player's last known moves the lead-in autoplays (R-282). */
export const LEAD_OWN_MOVES = 3;

/**
 * The lead-in: steps `from` up to (not including) `to`, the line's first
 * new step, are autoplayed; the steps before `from` are already on the board.
 */
export interface LearnLead {
  readonly from: number;
  readonly to: number;
}

/**
 * The lead-in of `line`: from its last `LEAD_OWN_MOVES` known steps before
 * the first new one (the opponent's replies in between included); null when
 * no known step comes before the first new one, as in a variation's first line.
 */
export function leadOf(line: LearnLine): LearnLead | null {
  const firstNew = line.steps.findIndex((step) => step.kind === 'new');
  const to = firstNew === -1 ? line.steps.length : firstNew;
  const known = line.steps
    .slice(0, to)
    .flatMap((step, i) => (step.kind === 'known' ? [i] : []));
  const from = known[Math.max(0, known.length - LEAD_OWN_MOVES)];
  return from === undefined ? null : { from, to };
}

export interface LearnSessionState {
  readonly line: LearnLine;
  /** The line's lead-in, autoplayed at the start of each round. */
  readonly lead: LearnLead | null;
  readonly round: LearnRound;
  /** The step to play next. */
  readonly index: number;
  /** Show the expected move's arrow. */
  readonly arrow: boolean;
  /** The learn state of each new key of the line. */
  readonly states: ReadonlyMap<string, LearnState>;
  readonly done: boolean;
}

export interface LearnEmit {
  readonly kind: 'learned';
  readonly key: string;
}

export interface LearnTransition {
  readonly state: LearnSessionState;
  readonly emit: LearnEmit | null;
  /** Whether the move played was the expected one. */
  readonly correct: boolean;
}

export const currentLearnStep = (
  s: LearnSessionState,
): LearnPlanStep | undefined => s.line.steps[s.index];

/** Where each round begins: after the part of the line already set up. */
const roundStart = (lead: LearnLead | null): number => lead?.from ?? 0;

/** Is the step at `index` played for the player: the opponent's, or in the lead-in? */
function autoplayed(
  line: LearnLine,
  lead: LearnLead | null,
  index: number,
): boolean {
  const inLead = lead !== null && index >= lead.from && index < lead.to;
  return inLead || line.steps[index]?.kind === 'opponent';
}

/** Is the session's current step played for the player, not asked of them? */
export const autoplaying = (s: LearnSessionState): boolean =>
  !s.done && autoplayed(s.line, s.lead, s.index);

/** Is the session playing its lead-in now (R-282), not an opponent's reply? */
export const inLeadIn = (s: LearnSessionState): boolean =>
  !s.done && s.lead !== null && s.index >= s.lead.from && s.index < s.lead.to;

/**
 * Did the player's own right answer come just before the current step: it
 * is the reply (or the next ask) that follows it, not the round's start?
 */
export const followsAnswer = (s: LearnSessionState): boolean =>
  s.index > roundStart(s.lead) && !autoplayed(s.line, s.lead, s.index - 1);

/** R-144: up front, only a new step in the arrows round shows its arrow. */
const arrowAt = (line: LearnLine, round: LearnRound, index: number): boolean =>
  round === 'arrows' && line.steps[index]?.kind === 'new';

/** How the player learns (R-205). */
export interface LearnSessionOptions {
  /** False skips the arrows round: each new move is asked blind first. */
  readonly arrows: boolean;
}

const WITH_ARROWS: LearnSessionOptions = { arrows: true };

export function startLearnSession(
  line: LearnLine,
  options: LearnSessionOptions = WITH_ARROWS,
): LearnSessionState {
  const round: LearnRound = options.arrows ? 'arrows' : 'blind';
  const start = options.arrows ? startLearn : askLearn;
  const states = new Map<string, LearnState>();
  for (const step of line.steps) {
    if (step.kind === 'new') states.set(step.key, start(step.key));
  }
  const lead = leadOf(line);
  const index = roundStart(lead);
  return {
    line,
    lead,
    round,
    index,
    arrow: arrowAt(line, round, index),
    states,
    done: line.steps.length === 0,
  };
}

/** The next step; past the last, the blind round or the end. */
function moveOn(s: LearnSessionState): LearnSessionState {
  const index = s.index + 1;
  if (index < s.line.steps.length)
    return { ...s, index, arrow: arrowAt(s.line, s.round, index) };
  if (s.round === 'arrows')
    return { ...s, round: 'blind', index: roundStart(s.lead), arrow: false };
  return { ...s, index, arrow: false, done: true };
}

const withState = (
  s: LearnSessionState,
  state: LearnState,
): ReadonlyMap<string, LearnState> => new Map(s.states).set(state.key, state);

/** A move that was not the expected one: no emit, `state` as given. */
const wrong = (state: LearnSessionState): LearnTransition => ({
  state,
  emit: null,
  correct: false,
});

const goOn = (
  s: LearnSessionState,
  emit: LearnEmit | null = null,
): LearnTransition => ({ state: moveOn(s), emit, correct: true });

const showArrow = (s: LearnSessionState): LearnSessionState =>
  s.arrow ? s : { ...s, arrow: true };

/** An autoplayed step (the opponent's, or in the lead-in), once the UI has animated it. */
export function advanceLearn(s: LearnSessionState): LearnSessionState {
  return autoplaying(s) ? moveOn(s) : s;
}

const learnStateOf = (s: LearnSessionState, key: string): LearnState =>
  s.states.get(key) ?? startLearn(key);

/** A known move, in either round: no grade; a wrong move shows its arrow. */
const playKnown = (s: LearnSessionState, right: boolean): LearnTransition =>
  right ? goOn(s) : wrong(showArrow(s));

/** Arrows round, new move: wrong changes nothing; right marks it seen. */
function arrowsNew(
  s: LearnSessionState,
  step: LearnPlanStep,
  right: boolean,
  now: Date,
): LearnTransition {
  if (!right) return wrong(s);
  const seen = learnStep(learnStateOf(s, step.key), 'seen', now);
  return goOn({ ...s, states: withState(s, seen) });
}

/**
 * Blind round, new move: while its arrow is shown, the right move asks it
 * blind again at the same step; asked blind, the right move learns it and a
 * wrong one shows the arrow again.
 */
function blindNew(
  s: LearnSessionState,
  step: LearnPlanStep,
  right: boolean,
  now: Date,
): LearnTransition {
  const before = learnStateOf(s, step.key);
  if (before.step === 'shown') {
    if (!right) return wrong(s);
    const asked = learnStep(before, 'seen', now);
    const state = { ...s, arrow: false, states: withState(s, asked) };
    return { state, emit: null, correct: true };
  }
  const after = learnStep(before, right ? 'correct' : 'wrong', now);
  const states = withState(s, after);
  if (!right) return wrong({ ...s, arrow: true, states });
  return goOn({ ...s, states }, { kind: 'learned', key: step.key });
}

/** The player's move at a player step; anywhere else it changes nothing. */
export function playLearn(
  s: LearnSessionState,
  san: string,
  now: Date,
): LearnTransition {
  const step = currentLearnStep(s);
  if (s.done || step === undefined || autoplaying(s)) return wrong(s);
  const right = san === step.move.san;
  if (step.kind === 'known') return playKnown(s, right);
  return s.round === 'arrows'
    ? arrowsNew(s, step, right, now)
    : blindNew(s, step, right, now);
}
