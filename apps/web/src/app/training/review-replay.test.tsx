// The line replayed when a Review item loads (R-308, #489): the board
// starts from the line's root and plays its moves about 0.3 s apart up to
// the asked position, taking no move meanwhile; a press on the board or
// any key skips to the asked position. A chained item, a learn session and
// reduced motion have no replay.
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import {
  fenOf,
  findLegalMove,
  moveKey,
  positionKey,
  START_KEY,
  startReview,
  type ReviewState,
} from '@mychess/chess';
import type { TrainingResult } from '@mychess/domain';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON, pathOf } from '../../../test/fixtures/repertoires';
import { prefersReducedMotion } from '../../../test/motion';
import { MESSAGES } from '../../i18n/catalogue';
import { isKey } from '../board/squares';
import type { TrainingData } from '../../lib/training-data';
import { dayOf } from '../../lib/training-day';
import type { FrameParts } from './drill';
import { FEEDBACK_MS } from './drill-input';
import { LearnDrill } from './learn-drill';
import { ReviewDrill } from './review-drill';

const T = MESSAGES.training;
const NOW = new Date('2026-10-25T08:00:00Z');
const DAY = 86_400_000;
const STEP = 300;
const LONDON_ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const london = graphOf(LONDON);
/** 1. d4 d5 2. Bf4 Nf6 3. e3: the London's line to its third move. */
const LINE = pathOf(london, ['d4', 'd5', 'Bf4', 'Nf6', 'e3']);
/** The positions the board shows from the root to the one where 3. e3 is asked. */
const POSITIONS = [START_KEY, ...LINE.slice(0, -1).map((m) => m.to)].map(fenOf);
const at = (i: number): string => {
  const fen = POSITIONS[i];
  if (fen === undefined) throw new Error(`no position ${String(i)}`);
  return fen;
};
const ASKED = at(4);
const E3 = moveKey(LINE[3]?.to ?? '', 'e3');
const D4 = moveKey(START_KEY, 'd4');
const BF4 = moveKey(LINE[1]?.to ?? '', 'Bf4');

/** What the board was told to show, newest last; and its handlers. */
const ground = vi.hoisted(() => {
  const sets: Config[] = [];
  const handlers: {
    after: ((orig: Key, dest: Key) => void) | null;
    select: ((square: Key) => void) | null;
  } = { after: null, select: null };
  return { sets, handlers };
});

vi.mock('@lichess-org/chessground', () => ({
  Chessground: (_: HTMLElement, config: Config) => {
    const after = config.movable?.events?.after;
    ground.handlers.after =
      after === undefined
        ? null
        : (orig, dest) => {
            after(orig, dest, { premove: false });
          };
    ground.handlers.select = config.events?.select ?? null;
    ground.sets.push(config);
    return {
      set: (next: Config) => {
        ground.sets.push(next);
      },
      setShapes: vi.fn(),
      selectSquare: vi.fn(),
      destroy: vi.fn(),
      state: { drawable: { current: undefined } },
    };
  },
}));

/** The newest value the board was given for `key`. */
const lastWith = <K extends keyof Config>(key: K): Config[K] | undefined =>
  ground.sets.filter((c) => key in c).at(-1)?.[key];

const fen = () => lastWith('fen');
const destCount = () => lastWith('movable')?.dests?.size ?? 0;

const dueReview = (key: string, daysAgo: number): ReviewState =>
  startReview(key, new Date(NOW.getTime() - (daysAgo + 1) * DAY));

function data(overrides: Partial<TrainingData> = {}): TrainingData {
  return {
    mode: 'review',
    entries: [
      {
        id: LONDON_ID,
        name: 'Londono sistema',
        side: 'white',
        kind: 'own',
        active: true,
        variationTitles: {},
        graph: london,
      },
    ],
    others: [],
    reviews: [dueReview(E3, 1)],
    tracked: [E3],
    knownWithoutLearning: [],
    coachNotes: [],
    limits: { reviews: 20 },
    allowance: {
      variationsPerDay: 1,
      ownVariationsPerDay: [],
      startedToday: [],
    },
    openVariations: [],
    learnArrows: true,
    reviewBudget: 20,
    breakEvery: 10,
    now: NOW,
    ...overrides,
  };
}

let recorded: TrainingResult[];

function frame(parts: FrameParts) {
  return (
    <main>
      {parts.board}
      <div data-testid="panel">{parts.panel}</div>
      <footer>{parts.actions}</footer>
    </main>
  );
}

function renderDrill(d: TrainingData = data()) {
  const Drill = d.mode === 'review' ? ReviewDrill : LearnDrill;
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <Drill
        data={d}
        day={dayOf(d)}
        sync={{
          record: (r) => {
            recorded.push(r);
          },
          unsynced: 0,
          retry: vi.fn(),
        }}
        links={{
          back: '/repertoires/x',
          learn: '/training?mode=learn',
          review: '/training?mode=review',
        }}
        frame={frame}
        clock={{ now: () => NOW, newId: () => crypto.randomUUID() }}
      />
    </NextIntlClientProvider>,
  );
}

/** Plays `san` on the board, in the position the board shows. */
function drag(san: string): void {
  const shown = fen();
  const move =
    shown === undefined ? null : findLegalMove(positionKey(shown), san);
  if (move === null || !isKey(move.orig) || !isKey(move.dest))
    throw new Error(`${san} is not a move on the board`);
  const { orig, dest } = move;
  act(() => {
    ground.handlers.after?.(orig, dest);
  });
}

function wait(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Lets `n` moves of the replay play: each step's timer starts once the last one is drawn. */
function replayed(n: number): void {
  for (let i = 0; i < n; i += 1) wait(STEP);
}

const panel = () => screen.getByTestId('panel').textContent;
const kinds = () => recorded.map((r) => r.kind);
const hint = () => screen.getByRole('button', { name: T.review.hint });

beforeEach(() => {
  vi.useFakeTimers();
  recorded = [];
  ground.sets.length = 0;
  ground.handlers.after = null;
  ground.handlers.select = null;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a Review item replays its line to the asked position (R-308)', () => {
  it('opens on the root and plays each move about 0.3 s apart, in order', () => {
    renderDrill();
    expect(fen()).toBe(at(0));
    expect(panel()).toContain(T.review.leadIn);
    for (const i of [1, 2, 3]) {
      wait(STEP - 1);
      expect(fen()).toBe(at(i - 1));
      wait(1);
      expect(fen()).toBe(at(i));
      expect(panel()).toContain(T.review.leadIn);
    }
    wait(STEP);
    expect(fen()).toBe(ASKED);
    expect(lastWith('lastMove')).toEqual(['g8', 'f6']);
    expect(panel()).toContain(T.review.prompt);
    expect(panel()).not.toContain(T.review.leadIn);
  });

  it('shows the line so far as far as the board has played it', () => {
    renderDrill();
    expect(panel()).not.toContain('1. d4');
    wait(STEP);
    expect(panel()).toContain('1. d4');
    expect(panel()).not.toContain('d5');
    replayed(3);
    expect(panel()).toContain('1. d4 d5 2. Bf4 Nf6');
  });

  it('names the side asked while it replays, not each position’s', () => {
    renderDrill();
    wait(STEP);
    expect(panel()).toContain(T.drill.toMove.white);
    expect(panel()).not.toContain(T.drill.toMove.black);
  });

  it('takes no move and no hint while it replays, and takes the move once at the asked position', () => {
    renderDrill();
    expect(destCount()).toBe(0);
    act(() => {
      ground.handlers.after?.('d2', 'd4');
    });
    expect(kinds()).toEqual([]);
    expect(hint().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(hint());
    expect(kinds()).toEqual([]);
    replayed(4);
    expect(destCount()).toBeGreaterThan(0);
    expect(hint().getAttribute('aria-disabled')).toBe('false');
    drag('e3');
    expect(kinds()).toEqual(['pass']);
  });

  it('skips to the asked position on a press on the board', () => {
    renderDrill();
    wait(STEP);
    act(() => {
      ground.handlers.select?.('e4');
    });
    expect(fen()).toBe(ASKED);
    expect(panel()).toContain(T.review.prompt);
    drag('e3');
    expect(kinds()).toEqual(['pass']);
  });

  it('skips to the asked position on any key', () => {
    renderDrill();
    fireEvent.keyDown(window, { key: 'x' });
    expect(fen()).toBe(ASKED);
    expect(destCount()).toBeGreaterThan(0);
    // Once there, a key changes nothing: no move was taken for it.
    fireEvent.keyDown(window, { key: 'x' });
    wait(STEP);
    expect(fen()).toBe(ASKED);
    expect(kinds()).toEqual([]);
  });

  it('does not replay the line when the next item continues it after a right answer: the reply slides in as before', () => {
    renderDrill(
      data({
        reviews: [dueReview(D4, 2), dueReview(BF4, 1)],
        tracked: [D4, BF4],
      }),
    );
    expect(fen()).toBe(at(0));
    expect(panel()).toContain(T.review.prompt);
    drag('d4');
    wait(FEEDBACK_MS);
    expect(fen()).toBe(at(2));
    expect(panel()).not.toContain(T.review.leadIn);
    wait(200);
    expect(destCount()).toBeGreaterThan(0);
    drag('Bf4');
    expect(kinds()).toEqual(['pass', 'pass']);
  });

  it('replays again when a new item loads after one is answered', () => {
    const kid = pathOf(london, ['d4', 'Nf6', 'Bf4']);
    const kidBf4 = moveKey(kid[1]?.to ?? '', 'Bf4');
    renderDrill(
      data({
        reviews: [dueReview(E3, 3), dueReview(kidBf4, 1)],
        tracked: [E3, kidBf4],
      }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    drag('e3');
    wait(FEEDBACK_MS);
    expect(fen()).toBe(at(0));
    expect(panel()).toContain(T.review.leadIn);
    replayed(2);
    expect(fen()).toBe(fenOf(kid[1]?.to ?? ''));
    expect(panel()).toContain(T.review.prompt);
  });

  it('replays the line of an item that loaded behind a break once the player keeps going', () => {
    const kid = pathOf(london, ['d4', 'Nf6', 'Bf4']);
    const kidBf4 = moveKey(kid[1]?.to ?? '', 'Bf4');
    renderDrill(
      data({
        reviews: [dueReview(E3, 3), dueReview(kidBf4, 1)],
        tracked: [E3, kidBf4],
        breakEvery: 1,
      }),
    );
    fireEvent.keyDown(window, { key: ' ' });
    drag('e3');
    wait(FEEDBACK_MS);
    replayed(2);
    const keepGoing = screen.getByRole('button', {
      name: T.break.keepGoing,
    });
    fireEvent.click(keepGoing);
    expect(fen()).toBe(at(0));
    expect(panel()).toContain(T.review.leadIn);
    replayed(2);
    expect(fen()).toBe(fenOf(kid[1]?.to ?? ''));
    expect(panel()).toContain(T.review.prompt);
  });

  it('opens on the asked position under reduced motion, as before', () => {
    prefersReducedMotion(true);
    renderDrill();
    expect(fen()).toBe(ASKED);
    expect(panel()).toContain(T.review.prompt);
    expect(destCount()).toBeGreaterThan(0);
    drag('e3');
    expect(kinds()).toEqual(['pass']);
  });

  it('replays when the system asks for no less motion', () => {
    prefersReducedMotion(false);
    renderDrill();
    expect(fen()).toBe(at(0));
    expect(panel()).toContain(T.review.leadIn);
  });
});

describe('a learn session has no replay (R-308 is Review only)', () => {
  it('opens its first line on the root, asking at once', () => {
    renderDrill(
      data({
        mode: 'learn',
        reviews: [],
        tracked: [],
        openVariations: [],
      }),
    );
    expect(fen()).toBe(fenOf(START_KEY));
    expect(panel()).not.toContain(T.review.leadIn);
    expect(panel()).toContain(T.learn.arrows);
  });
});
