import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph } from '../repertoire/graph';
import { learnPlan, type LearnLine } from './learn-plan';
import {
  advanceLearn,
  autoplaying,
  currentLearnStep,
  followsAnswer,
  inLeadIn,
  leadOf,
  playLearn,
  startLearnSession,
  type LearnEmit,
  type LearnSessionState,
} from './learn-session';

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Two variations sharing 1. e4 e5 2. Nf3 Nc6 3. Bc4.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
);
const now = new Date('2026-10-25T10:00:00Z');
const italianRepertoire = { id: 'r', graph: italian, paused: false };
const [variationOne = '', variationTwo = ''] = italian.variations.map(
  (c) => c.id,
);
// Variation one whole, then variation two once variation one is learned: its
// shared moves covered, 4. d3 new.
const firstVariation = learnPlan(italianRepertoire, new Set(), variationOne);
const plan = [
  ...firstVariation,
  ...learnPlan(
    italianRepertoire,
    new Set(firstVariation.flatMap((l) => l.steps.map((s) => s.key))),
    variationTwo,
  ),
];
function lineAt(i: number): LearnLine {
  const line = plan[i];
  if (line === undefined) throw new Error(`no line ${String(i)}`);
  return line;
}
const first = lineAt(0);
const second = lineAt(1);
// The first line with 2. Nf3 covered: a covered step after a new one, which the
// player still plays (the lead-in takes only the covered steps before the
// first new one).
const mixed: LearnLine = {
  ...first,
  steps: first.steps.map((step) =>
    step.move.san === 'Nf3' ? { ...step, kind: 'covered' as const } : step,
  ),
};
/** `s` advanced through whatever is autoplayed, to the step the player is asked. */
function leadEnd(s: LearnSessionState): LearnSessionState {
  let state = s;
  while (autoplaying(state)) state = advanceLearn(state);
  return state;
}
/** `s` played on, through the new step and the replies, to the covered step. */
function atCovered(s: LearnSessionState): LearnSessionState {
  let state = s;
  while (currentLearnStep(state)?.kind !== 'covered') {
    const step = currentLearnStep(state);
    if (step === undefined) throw new Error('no covered step');
    state = autoplaying(state)
      ? advanceLearn(state)
      : playLearn(state, step.move.san, now).state;
  }
  return state;
}
/** A line of covered and opponent steps, then one new step. */
function coveredLine(coveredCount: number): LearnLine {
  const template = first.steps[0];
  if (template === undefined) throw new Error('no step');
  const plies = coveredCount * 2;
  const steps = Array.from({ length: plies }, (_, i) => ({
    ...template,
    key: `k${String(i)}`,
    kind: i % 2 === 0 ? ('covered' as const) : ('opponent' as const),
  }));
  return {
    ...first,
    steps: [...steps, { ...template, key: 'new', kind: 'new' as const }],
  };
}
const keyOf = (line: LearnLine, san: string): string => {
  const step = line.steps.find((s) => s.move.san === san);
  if (step === undefined) throw new Error(san);
  return step.key;
};
const stepOf = (s: LearnSessionState, san: string) =>
  s.states.get(keyOf(s.line, san))?.step;

/** Plays each step's right move (or advances an opponent step) through one round. */
function runRound(s: LearnSessionState): {
  state: LearnSessionState;
  emits: LearnEmit[];
} {
  const emits: LearnEmit[] = [];
  const round = s.round;
  let state = s;
  while (!state.done && state.round === round) {
    const step = currentLearnStep(state);
    if (step === undefined) throw new Error('no step');
    if (autoplaying(state)) {
      state = advanceLearn(state);
      continue;
    }
    const t = playLearn(state, step.move.san, now);
    if (t.emit !== null) emits.push(t.emit);
    state = t.state;
  }
  return { state, emits };
}
const blindStart = (line: LearnLine) => runRound(startLearnSession(line)).state;

describe('learnSession', () => {
  it('starts the arrows round at the first step with the arrow on', () => {
    const s = startLearnSession(first);
    expect(s).toMatchObject({
      round: 'arrows',
      index: 0,
      arrow: true,
      done: false,
    });
    expect(currentLearnStep(s)?.move.san).toBe('e4');
    expect(stepOf(s, 'e4')).toBe('shown');
  });
  it('holds learn states for the new keys only', () => {
    const s = startLearnSession(second);
    expect([...s.states.keys()]).toEqual([keyOf(second, 'd3')]);
  });
  it('the right arrow move asks the move blind next and goes on', () => {
    const t = playLearn(startLearnSession(first), 'e4', now);
    expect(t.correct).toBe(true);
    expect(t.emit).toBeNull();
    expect(t.state.index).toBe(1);
    expect(t.state.arrow).toBe(false);
    expect(stepOf(t.state, 'e4')).toBe('asked');
    expect(advanceLearn(t.state).arrow).toBe(true);
  });
  it('advances an opponent step, and nothing else', () => {
    const atReply = playLearn(startLearnSession(first), 'e4', now).state;
    const afterReply = advanceLearn(atReply);
    expect(afterReply.index).toBe(2);
    expect(currentLearnStep(afterReply)?.move.san).toBe('Nf3');
    expect(advanceLearn(afterReply)).toBe(afterReply);
  });
  it('a wrong arrow move changes nothing', () => {
    const s = startLearnSession(first);
    const t = playLearn(s, 'd4', now);
    expect(t.correct).toBe(false);
    expect(t.emit).toBeNull();
    expect(t.state).toBe(s);
  });
  it('play at an opponent step changes nothing', () => {
    const s = playLearn(startLearnSession(first), 'e4', now).state;
    const t = playLearn(s, 'e5', now);
    expect(t).toEqual({ state: s, emit: null, correct: false });
    expect(t.state).toBe(s);
  });
  it('turns to the blind round after the last arrow step', () => {
    const { state, emits } = runRound(startLearnSession(first));
    expect(state).toMatchObject({
      round: 'blind',
      index: 0,
      arrow: false,
      done: false,
    });
    expect(emits).toEqual([]);
    expect(
      first.steps
        .filter((x) => x.kind === 'new')
        .map((x) => state.states.get(x.key)?.step),
    ).toEqual(['asked', 'asked', 'asked', 'asked']);
  });
  it('a right blind move on a new step emits tracked and goes on', () => {
    const t = playLearn(blindStart(first), 'e4', now);
    expect(t.correct).toBe(true);
    expect(t.emit).toEqual({ kind: 'tracked', key: keyOf(first, 'e4') });
    expect(t.state.index).toBe(1);
    expect(stepOf(t.state, 'e4')).toBe('tracked');
  });
  it('a wrong blind move shows the arrow, then asks the same step blind again', () => {
    const atNf3 = advanceLearn(playLearn(blindStart(first), 'e4', now).state);
    const wrong = playLearn(atNf3, 'd4', now);
    expect(wrong.correct).toBe(false);
    expect(wrong.emit).toBeNull();
    expect(wrong.state.arrow).toBe(true);
    expect(wrong.state.index).toBe(2);
    expect(stepOf(wrong.state, 'Nf3')).toBe('shown');

    const stillWrong = playLearn(wrong.state, 'd4', now);
    expect(stillWrong.correct).toBe(false);
    expect(stillWrong.state).toBe(wrong.state);

    const seen = playLearn(wrong.state, 'Nf3', now);
    expect(seen.correct).toBe(true);
    expect(seen.emit).toBeNull();
    expect(seen.state.arrow).toBe(false);
    expect(seen.state.index).toBe(2);
    expect(stepOf(seen.state, 'Nf3')).toBe('asked');

    const learned = playLearn(seen.state, 'Nf3', now);
    expect(learned.emit).toEqual({ kind: 'tracked', key: keyOf(first, 'Nf3') });
    expect(learned.state.index).toBe(3);
  });
  it('ends when the blind round ends, each new key learned once', () => {
    const { state, emits } = runRound(blindStart(first));
    expect(state.done).toBe(true);
    expect(state.arrow).toBe(false);
    expect(currentLearnStep(state)).toBeUndefined();
    expect(emits.map((e) => e.key)).toEqual(
      first.steps.filter((x) => x.kind === 'new').map((x) => x.key),
    );
    expect([...state.states.values()].every((x) => x.step === 'tracked')).toBe(
      true,
    );
  });
  it('play and advance change nothing once done', () => {
    const { state } = runRound(blindStart(first));
    expect(playLearn(state, 'e4', now)).toEqual({
      state,
      emit: null,
      correct: false,
    });
    expect(advanceLearn(state)).toBe(state);
  });
  it('a covered step goes on in the arrows round without a learn state', () => {
    const s = atCovered(startLearnSession(mixed));
    const t = playLearn(s, 'Nf3', now);
    expect(t.correct).toBe(true);
    expect(t.state.index).toBe(s.index + 1);
    expect(t.state.states).toEqual(s.states);
  });
  it('a covered step emits nothing blind; a wrong move shows its arrow only', () => {
    const blind = atCovered(blindStart(mixed));
    const wrong = playLearn(blind, 'd4', now);
    expect(wrong).toMatchObject({ emit: null, correct: false });
    expect(wrong.state.arrow).toBe(true);
    expect(wrong.state.index).toBe(blind.index);
    expect(wrong.state.states).toBe(blind.states);

    const fixed = playLearn(wrong.state, 'Nf3', now);
    expect(fixed).toMatchObject({ emit: null, correct: true });
    expect(fixed.state.arrow).toBe(false);
    expect(fixed.state.index).toBe(blind.index + 1);
  });
  it('starts a line that opens with a new step with its arrow (R-144)', () => {
    const s = startLearnSession(mixed);
    expect(currentLearnStep(s)?.kind).toBe('new');
    expect(s).toMatchObject({ round: 'arrows', index: 0, arrow: true });
  });
  it('in the arrows round shows an arrow on new steps only (R-144)', () => {
    const arrows: [string, boolean][] = [];
    let s = startLearnSession(mixed);
    while (s.round === 'arrows') {
      const step = currentLearnStep(s);
      if (step === undefined) throw new Error('no step');
      arrows.push([`${step.kind}:${step.move.san}`, s.arrow]);
      s = autoplaying(s)
        ? advanceLearn(s)
        : playLearn(s, step.move.san, now).state;
    }
    expect(arrows).toEqual([
      ['new:e4', true],
      ['opponent:e5', false],
      ['covered:Nf3', false],
      ['opponent:Nc6', false],
      ['new:Bc4', true],
      ['opponent:Bc5', false],
      ['new:c3', true],
    ]);
  });
  it('a wrong move on a covered step in the arrows round shows its arrow, the right one goes on', () => {
    const s = atCovered(startLearnSession(mixed));
    const wrong = playLearn(s, 'd4', now);
    expect(wrong).toMatchObject({ emit: null, correct: false });
    expect(wrong.state).toMatchObject({
      round: 'arrows',
      index: s.index,
      arrow: true,
    });
    expect(wrong.state.states).toBe(s.states);

    const again = playLearn(wrong.state, 'd4', now);
    expect(again.correct).toBe(false);
    expect(again.state).toBe(wrong.state);

    const right = playLearn(wrong.state, 'Nf3', now);
    expect(right).toMatchObject({ emit: null, correct: true });
    expect(right.state).toMatchObject({ index: s.index + 1, arrow: false });
    expect(right.state.states).toEqual(s.states);
  });
  it('a wrong move on a new step in the arrows round changes nothing', () => {
    let s = startLearnSession(second);
    while (currentLearnStep(s)?.kind !== 'new') {
      const step = currentLearnStep(s);
      if (step === undefined) throw new Error('no step');
      s = autoplaying(s)
        ? advanceLearn(s)
        : playLearn(s, step.move.san, now).state;
    }
    const t = playLearn(s, 'h3', now);
    expect(t).toEqual({ state: s, emit: null, correct: false });
  });
  it('an empty line starts done', () => {
    const empty: LearnLine = { ...first, steps: [] };
    const s = startLearnSession(empty);
    expect(s).toMatchObject({ done: true, arrow: false });
    expect(currentLearnStep(s)).toBeUndefined();
    expect(playLearn(s, 'e4', now)).toEqual({
      state: s,
      emit: null,
      correct: false,
    });
  });
  it('emits only the new move of a line with covered steps', () => {
    const { emits } = runRound(blindStart(second));
    expect(emits).toEqual([{ kind: 'tracked', key: keyOf(second, 'd3') }]);
  });
});

describe('the lead-in and branch points (R-282)', () => {
  /** `line` with a branch point at each of the steps `at`. */
  const branchingAt = (line: LearnLine, ...at: number[]): LearnLine => ({
    ...line,
    steps: line.steps.map((step, i) => ({
      ...step,
      branches: at.includes(i),
    })),
  });

  it('stops short of the last branch point among the player’s last 3 covered moves', () => {
    const line = coveredLine(5);
    expect(leadOf(line)).toEqual({ to: 4 });
    expect(leadOf(branchingAt(line, 7))).toEqual({ to: 7 });
    expect(leadOf(branchingAt(line, 6, 8))).toEqual({ to: 8 });
  });
  it('ignores a branch point before them or at their first move', () => {
    const line = coveredLine(5);
    expect(leadOf(branchingAt(line, 2))).toEqual({ to: 4 });
    expect(leadOf(branchingAt(line, 4))).toEqual({ to: 4 });
  });
  it('autoplays right up to the branch point, then asks the player', () => {
    let s = startLearnSession(branchingAt(coveredLine(5), 6));
    let steps = 0;
    while (autoplaying(s)) {
      steps += 1;
      s = advanceLearn(s);
    }
    expect(steps).toBe(6);
    expect(currentLearnStep(s)?.kind).toBe('covered');
    expect(s.index).toBe(6);
  });
  it('has no lead-in for 3 or fewer covered moves, branch point or not', () => {
    expect(leadOf(branchingAt(coveredLine(3), 2))).toBeNull();
  });
});

describe('the lead-in (R-282)', () => {
  it('has none for a first line, which opens with a new move', () => {
    expect(leadOf(first)).toBeNull();
    expect(startLearnSession(first)).toMatchObject({ lead: null, index: 0 });
  });
  it('has none up to 3 covered own moves before the new one: the player plays them', () => {
    expect(leadOf(second)).toBeNull();
    expect(leadOf(coveredLine(3))).toBeNull();
    const s = startLearnSession(second);
    expect(s).toMatchObject({ index: 0, arrow: false });
    expect(autoplaying(s)).toBe(false);
    expect(currentLearnStep(s)?.kind).toBe('covered');
  });
  it('autoplays all but the last 3 covered own moves, with the replies', () => {
    expect(leadOf(coveredLine(4))).toEqual({ to: 2 });
    const line = coveredLine(5);
    expect(leadOf(line)).toEqual({ to: 4 });
    const s = startLearnSession(line);
    expect(s).toMatchObject({ index: 0, lead: { to: 4 } });
    expect(autoplaying(s)).toBe(true);
  });
  it('autoplays step by step, then asks the 3rd last covered move as a covered one', () => {
    let s = startLearnSession(coveredLine(5));
    let steps = 0;
    while (autoplaying(s)) {
      steps += 1;
      s = advanceLearn(s);
    }
    expect(steps).toBe(4);
    expect(currentLearnStep(s)?.kind).toBe('covered');
    expect(s).toMatchObject({ index: 4, arrow: false });
  });
  it('is never asked of the player: a move at an autoplayed step changes nothing', () => {
    const s = startLearnSession(coveredLine(5));
    expect(playLearn(s, 'e4', now)).toEqual({
      state: s,
      emit: null,
      correct: false,
    });
  });
  it('begins the blind round with the lead-in again', () => {
    const { state } = runRound(startLearnSession(coveredLine(5)));
    expect(state.round).toBe('blind');
    expect(state.index).toBe(0);
    expect(autoplaying(state)).toBe(true);
  });
  it('is no answer: the lead-in follows none, the reply after the first played move does', () => {
    const s = startLearnSession(coveredLine(5));
    expect(followsAnswer(s)).toBe(false);
    expect(followsAnswer(leadEnd(s))).toBe(false);
    const answered = playLearn(leadEnd(s), 'e4', now).state;
    expect(followsAnswer(answered)).toBe(true);
  });
  it('is in the lead-in only through its steps, not at an opponent reply or after it', () => {
    const lead = startLearnSession(coveredLine(5));
    expect(inLeadIn(lead)).toBe(true);
    expect(inLeadIn(leadEnd(lead))).toBe(false);
    // A first line's opening reply is the opponent's, not a lead-in.
    expect(inLeadIn(startLearnSession(first))).toBe(false);
    expect(inLeadIn(startLearnSession({ ...first, steps: [] }))).toBe(false);
  });
  it('learns only the new move, the covered ones played by the player after the lead-in', () => {
    const arrows = runRound(startLearnSession(coveredLine(5)));
    const blind = runRound(arrows.state);
    expect(blind.state.done).toBe(true);
    expect(blind.emits).toEqual([{ kind: 'tracked', key: 'new' }]);
  });
});

describe('learnSession without arrows (R-205)', () => {
  const noArrows = { arrows: false } as const;
  const newKeys = first.steps.filter((x) => x.kind === 'new').map((x) => x.key);

  it('starts in the blind round at the first step, no arrow, each new move asked', () => {
    const s = startLearnSession(first, noArrows);
    expect(s).toMatchObject({
      round: 'blind',
      index: 0,
      arrow: false,
      done: false,
    });
    expect(newKeys.map((key) => s.states.get(key)?.step)).toEqual(
      newKeys.map(() => 'asked'),
    );
  });
  it('learns a new move at its first right answer', () => {
    const t = playLearn(startLearnSession(first, noArrows), 'e4', now);
    expect(t.correct).toBe(true);
    expect(t.emit).toEqual({ kind: 'tracked', key: keyOf(first, 'e4') });
    expect(t.state.index).toBe(1);
  });
  it('shows the arrow after a wrong answer; the arrow move then asks it blind again (R-59)', () => {
    const wrong = playLearn(startLearnSession(first, noArrows), 'd4', now);
    expect(wrong.correct).toBe(false);
    expect(wrong.emit).toBeNull();
    expect(wrong.state.arrow).toBe(true);
    expect(stepOf(wrong.state, 'e4')).toBe('shown');
    const seen = playLearn(wrong.state, 'e4', now);
    expect(seen.emit).toBeNull();
    expect(seen.state.arrow).toBe(false);
    expect(seen.state.index).toBe(0);
    const learned = playLearn(seen.state, 'e4', now);
    expect(learned.emit).toEqual({ kind: 'tracked', key: keyOf(first, 'e4') });
  });
  it('ends after its one round, each new move learned once', () => {
    const { state, emits } = runRound(startLearnSession(first, noArrows));
    expect(state.done).toBe(true);
    expect(emits.map((e) => e.key)).toEqual(newKeys);
  });
  it('plays covered moves for context and learns only the new one', () => {
    const { state, emits } = runRound(startLearnSession(second, noArrows));
    expect(state.done).toBe(true);
    expect(emits).toEqual([{ kind: 'tracked', key: keyOf(second, 'd3') }]);
  });
  it('keeps the arrows round by default (R-144)', () => {
    expect(startLearnSession(first)).toEqual(
      startLearnSession(first, { arrows: true }),
    );
    expect(startLearnSession(first, { arrows: true }).round).toBe('arrows');
  });
});
