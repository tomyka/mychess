import {
  allowanceOf,
  findLegalMove,
  learnLines,
  moveKey,
  playLearn,
  positionAfterMove,
  START_KEY,
  type BoardMove,
  type RepertoireGraph,
  type Side,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf } from '../../../test/fixtures/repertoires';
import {
  advanced,
  afterPlay,
  answeredAwaitingReply,
  askedStep,
  frameOf,
  isDone,
  leadingIn,
  moveSliding,
  released,
  shownKey,
  startLearnDrill,
  type LearnDrillState,
} from './learn-drill-state';

const NOW = new Date('2026-10-25T08:00:00Z');

/** A drill over a short White line, 1. d4 d5 2. Bf4, with its arrows. */
function drill(): LearnDrillState {
  const lines = learnLines({
    repertoires: [
      { id: 'london', graph: graphOf('1. d4 d5 2. Bf4 *'), active: true },
    ],
    tracked: new Set(),
    allowance: allowanceOf({ variationsPerDay: 1 }),
    openVariations: new Map(),
  });
  return startLearnDrill(lines, new Map(), { arrows: true });
}

/** The legal move `san` on the board of `s`. */
function moveOf(s: LearnDrillState, san: string): BoardMove {
  const move = findLegalMove(shownKey(s), san);
  if (move === null) throw new Error(`${san} is legal here`);
  return move;
}

/** Plays `san` on the board of `s`. */
function play(s: LearnDrillState, san: string): LearnDrillState {
  const { session } = s;
  if (session === null) throw new Error('the drill has a line');
  return afterPlay(s, moveOf(s, san), playLearn(session, san, NOW), NOW);
}

describe('the learn drill state', () => {
  it('holds a wrong move for the flash and takes no move meanwhile (#381)', () => {
    const start = drill();
    expect(shownKey(start)).toBe(START_KEY);
    const wrong = play(start, 'e4');
    expect(wrong.flash).toEqual({
      square: 'e4',
      kind: 'wrong',
      after: {
        key: positionAfterMove(START_KEY, moveOf(start, 'e4')),
        uci: 'e2e4',
      },
    });
    expect(frameOf(wrong).playable).toBe(false);
    const unflashed = { ...wrong, flash: null };
    expect(frameOf(unflashed).playable).toBe(true);
    expect(frameOf(unflashed).key).toBe(START_KEY);
    expect(frameOf(unflashed).arrow).toBe('d2d4');
  });

  it('takes no move from the board during a wrong move’s hold (#384)', () => {
    const wrong = play(drill(), 'e4');
    const held = frameOf(wrong);
    expect(held.playable).toBe(false);
    expect(held.key).not.toBe(START_KEY);
    expect(held.asked).toBe(START_KEY);
    expect(held.toMove).toBe('white');
    const unflashed = frameOf({ ...wrong, flash: null });
    expect(unflashed.playable).toBe(true);
  });

  it('flashes a right move without holding a position', () => {
    const right = play(drill(), 'd4');
    expect(right.flash).toEqual({ square: 'd4', kind: 'correct' });
  });
});

/** The drill over `graph` with its own moves `known` already tracked. */
function drillOver(
  graph: RepertoireGraph,
  side: Side,
  known: readonly string[],
  arrows = true,
): LearnDrillState {
  const tracked = new Set(
    known.map((san) => {
      const move = graph.moves.find((m) => m.san === san);
      if (move === undefined) throw new Error(`the line has ${san}`);
      return moveKey(move.from, san);
    }),
  );
  const lines = learnLines({
    repertoires: [{ id: 'r', graph, active: true }],
    tracked,
    allowance: allowanceOf({ variationsPerDay: 1 }),
    openVariations: new Map(),
  });
  return startLearnDrill(lines, new Map(), { arrows });
}

/** One thing happens: a slide ends, a flash ends, or the right move is played. */
function step(s: LearnDrillState): LearnDrillState {
  if (moveSliding(s)) return advanced(s);
  if (s.hold !== null) return released({ ...s, flash: null });
  const asked = askedStep(s);
  if (asked === undefined) throw new Error('nothing to do');
  return play(s, asked.move.san);
}

const OWN = ['d4', 'c4', 'Nc3', 'Bg5', 'e3'];
/** One line, no branch: the lead-in stops 3 own moves before 6. Nf3. */
const PLAIN = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 *';
/** Two lines branching after 5. e3: the lead-in runs up to that fork (R-282). */
const LONG =
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O (5... c6 6. Bd3) 6. Nf3 *';

/** \`s\` stepped on until \`done\` holds. */
function until(
  s: LearnDrillState,
  done: (t: LearnDrillState) => boolean,
): LearnDrillState {
  return done(s) ? s : until(step(s), done);
}

describe('the lead-in in the learn drill state (R-282)', () => {
  it('slides the known start in by itself, then asks the 3rd last known move as known', () => {
    let s = drillOver(graphOf(PLAIN), 'white', OWN);
    // 1. d4 d5 2. c4 e6 slide in: nothing asked, no answer to wait on.
    for (let i = 0; i < 4; i += 1) {
      expect(leadingIn(s)).toBe(true);
      expect(answeredAwaitingReply(s)).toBe(false);
      expect(frameOf(s).playable).toBe(false);
      s = step(s);
    }
    expect(leadingIn(s)).toBe(false);
    expect(askedStep(s)?.kind).toBe('known');
    expect(frameOf(s).playable).toBe(true);
    expect(frameOf(s).arrow).toBeUndefined();
  });

  it('after a played move the reply is an answer awaiting its reply, not lead-in', () => {
    let s = drillOver(graphOf(PLAIN), 'white', OWN);
    while (leadingIn(s)) s = step(s);
    s = step(s);
    s = step(s);
    expect(moveSliding(s)).toBe(true);
    expect(leadingIn(s)).toBe(false);
    expect(answeredAwaitingReply(s)).toBe(true);
  });

  it('opens each later line of a session with its own lead-in', () => {
    const start = drillOver(graphOf(LONG), 'white', OWN);
    expect(start.lines).toHaveLength(2);
    const later = until(start, (t) => t.at === 1 || isDone(t));
    expect(later.at).toBe(1);
    expect(later.session?.lead).toEqual({ to: 9 });
    expect(leadingIn(later)).toBe(true);
  });

  it('opens the blind round with the lead-in again', () => {
    const start = drillOver(graphOf(LONG), 'white', OWN);
    // The last arrows-round move is held for its flash first.
    const blind = until(
      start,
      (t) => t.session?.round === 'blind' && t.hold === null,
    );
    expect(leadingIn(blind)).toBe(true);
    const { session } = blind;
    if (session === null) throw new Error('the drill has a line');
    expect(session.index).toBe(0);
  });

  it('runs in the blind-only session when the arrows are off', () => {
    const s = drillOver(graphOf(PLAIN), 'white', OWN, false);
    expect(s.session?.round).toBe('blind');
    expect(leadingIn(s)).toBe(true);
  });

  it('counts the player’s own moves in a Black repertoire, the opponent’s first move included in the slide', () => {
    const black = graphOf(
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 *',
      'black',
    );
    let s = drillOver(black, 'black', ['c5', 'd6', 'cxd4', 'Nf6']);
    expect(s.session?.lead).toEqual({ to: 3 });
    // 1. e4 c5 2. Nf3 slide in; the player then plays 2...d6 as a known move.
    for (let i = 0; i < 3; i += 1) {
      expect(leadingIn(s)).toBe(true);
      s = step(s);
    }
    expect(leadingIn(s)).toBe(false);
    expect(askedStep(s)?.move.san).toBe('d6');
    expect(askedStep(s)?.kind).toBe('known');
  });

  it('has none when 3 or fewer own moves are known, as in a first line', () => {
    const s = drillOver(graphOf(PLAIN), 'white', ['d4', 'c4', 'Nc3']);
    expect(s.session?.lead).toBeNull();
    expect(leadingIn(s)).toBe(false);
    expect(askedStep(s)?.kind).toBe('known');
  });
});
