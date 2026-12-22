import {
  gamePositions,
  SAVED_ANALYSIS_MAX_PLIES,
  type PositionEvaluation,
  type Score,
} from '@mychess/chess';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { BoardProps } from '../../board/board';
import type { Engine } from '../../engine/engine';
import { GameViewer } from './game-viewer';
import { forgetEngineSwitch } from './use-engine-switch';

vi.mock('../../board/board', () => ({
  Board: ({ view, label }: BoardProps) => (
    <div
      data-testid="board"
      aria-label={label}
      data-fen={view.fen}
      data-orientation={view.orientation}
      data-turn={view.turnColor}
      data-last={view.lastMove.join(',')}
      data-check={String(view.check)}
      data-dests={String(view.dests.size)}
      data-shapes={String(view.autoShapes.length)}
    />
  ),
}));

vi.mock('./actions', () => ({
  saveGameAnalysisAction: vi.fn(() =>
    Promise.resolve({ ok: true, value: undefined }),
  ),
}));

const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';
const g = MESSAGES.games.game;
const POSITIONS = gamePositions(['e4', 'e5', 'Nf3']);
const FEN = POSITIONS.map((p) => p.fen);

function open(
  orientation: 'white' | 'black' = 'white',
  moves: readonly string[] = ['e4', 'e5', 'Nf3'],
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameViewer
        id={ID}
        positions={gamePositions(moves)}
        orientation={orientation}
        saved={null}
      />
    </NextIntlClientProvider>,
  );
}

const fen = (): string | null =>
  screen.getByTestId('board').getAttribute('data-fen');
const button = (name: string): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>('button', { name });
const control = (): HTMLElement => screen.getByTestId('analysis-control');
/** The analysis's live line, inside its control. */
const analysisSaid = (): string | null =>
  within(control()).getByRole('status').textContent;
/** The viewer's own live line, the current move: the other one. */
const movesSaid = (): string | null => {
  const [said] = screen
    .getAllByRole('status')
    .filter((s) => !control().contains(s));
  return said?.textContent ?? null;
};
const press = (key: string, init: KeyboardEventInit = {}): void => {
  fireEvent.keyDown(window, { key, ...init });
};

describe('GameViewer (#434)', () => {
  it('opens on the start position, named for assistive technology', () => {
    open();
    expect(fen()).toBe(FEN[0]);
    expect(screen.getByLabelText(g.boardLabel)).toBeDefined();
    expect(screen.getByText(g.startPosition)).toBeDefined();
  });

  it('lists the moves, White numbered', () => {
    open();
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4', 'e5', '2. Nf3']);
  });

  it('shows the board to the player: their side below, nothing to move', () => {
    open('black');
    const board = screen.getByTestId('board');
    expect(board.getAttribute('data-orientation')).toBe('black');
    expect(board.getAttribute('data-dests')).toBe('0');
    expect(fen()).toBe(FEN[0]);
  });

  it('gives the side to move, the last move and check of the position', () => {
    open('white', ['e4', 'e5', 'Bc4', 'Qh4', 'Bxf7+']);
    const board = screen.getByTestId('board');
    expect(board.getAttribute('data-turn')).toBe('white');
    fireEvent.click(button('1. e4'));
    expect(board.getAttribute('data-turn')).toBe('black');
    expect(board.getAttribute('data-last')).toBe('e2,e4');
    expect(board.getAttribute('data-check')).toBe('false');
    fireEvent.click(button('End'));
    expect(board.getAttribute('data-check')).toBe('true');
    expect(board.getAttribute('data-last')).toBe('c4,f7');
  });

  it('steps with Next, Previous, Start and End, disabled at the ends', () => {
    open();
    expect(button(g.start).disabled).toBe(true);
    expect(button(g.previous).disabled).toBe(true);
    fireEvent.click(button(g.next));
    expect(fen()).toBe(FEN[1]);
    expect(button(g.start).disabled).toBe(false);
    fireEvent.click(button(g.end));
    expect(fen()).toBe(FEN[3]);
    expect(button(g.next).disabled).toBe(true);
    expect(button(g.end).disabled).toBe(true);
    fireEvent.click(button(g.previous));
    expect(fen()).toBe(FEN[2]);
    fireEvent.click(button(g.start));
    expect(fen()).toBe(FEN[0]);
  });

  it('steps with the arrow keys, Home and End', () => {
    open();
    press('ArrowRight');
    press('ArrowRight');
    expect(fen()).toBe(FEN[2]);
    press('ArrowLeft');
    expect(fen()).toBe(FEN[1]);
    press('End');
    expect(fen()).toBe(FEN[3]);
    press('ArrowRight');
    expect(fen()).toBe(FEN[3]);
    press('Home');
    expect(fen()).toBe(FEN[0]);
    press('ArrowLeft');
    expect(fen()).toBe(FEN[0]);
  });

  it('leaves keys alone that a field, a modifier or the board already took', () => {
    open();
    const field = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(field, { key: 'ArrowRight' });
    press('ArrowRight', { ctrlKey: true });
    press('ArrowRight', { altKey: true });
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', { shiftKey: true });
    expect(fen()).toBe(FEN[0]);
    const taken = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      cancelable: true,
    });
    taken.preventDefault();
    window.dispatchEvent(taken);
    expect(fen()).toBe(FEN[0]);
    field.remove();
  });

  it('stops listening when it is gone', () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <GameViewer
          id={ID}
          positions={POSITIONS}
          orientation="white"
          saved={null}
        />
      </NextIntlClientProvider>,
    );
    unmount();
    expect(() => {
      press('ArrowRight');
    }).not.toThrow();
  });

  it('jumps to a move from the list and marks it current', () => {
    open();
    fireEvent.click(button('e5'));
    expect(fen()).toBe(FEN[2]);
    expect(button('e5').getAttribute('aria-current')).toBe('true');
    expect(button('1. e4').getAttribute('aria-current')).toBeNull();
    fireEvent.click(button('2. Nf3'));
    expect(fen()).toBe(FEN[3]);
    expect(button('2. Nf3').getAttribute('aria-current')).toBe('true');
    expect(button('e5').getAttribute('aria-current')).toBeNull();
  });

  it('marks no move at the start and says which move it is on', () => {
    open();
    expect(
      screen
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-current') === 'true'),
    ).toHaveLength(0);
    press('ArrowRight');
    expect(movesSaid()).toBe('1. e4');
    press('ArrowRight');
    expect(movesSaid()).toBe('e5');
    press('Home');
    expect(movesSaid()).toBe(g.startPosition);
  });

  it('copes with a game of no moves', () => {
    open('white', []);
    expect(fen()).toBe(FEN[0]);
    expect(button(g.next).disabled).toBe(true);
    expect(button(g.end).disabled).toBe(true);
    press('ArrowRight');
    expect(fen()).toBe(FEN[0]);
  });
});

/** White's view of each position of 1. e4 e5 2. Nf3: 2... e5 throws +2.3. */
const SCORES: readonly Score[] = [
  { kind: 'cp', cp: 20 },
  { kind: 'cp', cp: 20 },
  { kind: 'cp', cp: 250 },
  { kind: 'cp', cp: 250 },
];
/** The engine's best line from each position (UCI). */
const LINES: readonly (readonly string[])[] = [
  ['e2e4'],
  ['g7g6', 'd2d4'],
  ['g1f3'],
  ['d7d6'],
];

/** An engine that answers each position from the scripted scores and lines. */
function fakeEngine(): Engine {
  return {
    evaluate: (position) => {
      const at = FEN.indexOf(position);
      return Promise.resolve({
        score: SCORES[at] ?? { kind: 'cp', cp: 0 },
        best: LINES[at] ?? [],
      });
    },
    dispose: () => undefined,
  };
}

/** The analysis a finished run of the fake engine gives, by ply. */
const SAVED: readonly PositionEvaluation[] = SCORES.map((score, i) => ({
  score,
  best: [...(LINES[i] ?? [])],
}));

type Save = (
  id: string,
  evaluations: readonly PositionEvaluation[],
) => Promise<unknown>;

const saver = () =>
  vi.fn<Save>(() => Promise.resolve({ ok: true, value: undefined }));

function openAnalysed(
  openEngine: () => Engine = fakeEngine,
  {
    save = saver(),
    saved = null,
    positions = POSITIONS,
  }: {
    save?: Save;
    saved?: readonly PositionEvaluation[] | null;
    positions?: typeof POSITIONS;
  } = {},
): (next: Save) => void {
  const view = (with_: Save) => (
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameViewer
        id={ID}
        positions={positions}
        orientation="white"
        saved={saved}
        openEngine={openEngine}
        save={with_}
      />
    </NextIntlClientProvider>
  );
  const { rerender } = render(view(save));
  /** Renders the same viewer again with another `save`. */
  return (next) => {
    rerender(view(next));
  };
}

const moveButton = (text: RegExp): HTMLElement =>
  screen.getByRole('button', { name: text });

const engineSwitch = (): HTMLElement =>
  screen.getByRole('switch', { name: g.engine });

afterEach(() => {
  forgetEngineSwitch();
  window.localStorage.clear();
});

async function analyse(): Promise<void> {
  fireEvent.click(engineSwitch());
  await screen.findByRole('group', { name: MESSAGES.games.filters.black });
}

describe('GameViewer analysis (R-286)', () => {
  it('opens no engine before the switch is on', async () => {
    const openEngine = vi.fn<() => Engine>(fakeEngine);
    openAnalysed(openEngine);
    await flush();
    expect(openEngine).not.toHaveBeenCalled();
  });

  it('starts at once, and shows the bar of the position on screen, when the device remembers the switch on', async () => {
    window.localStorage.setItem('mychess.engine', '1');
    openAnalysed();
    const bar = screen.getByTestId('advantage-bar');
    await waitFor(() => {
      expect(bar.getAttribute('aria-busy')).toBe('false');
    });
    expect(bar.getAttribute('aria-label')).toBe('Evaluation +0.2');
    fireEvent.click(button(g.next));
    fireEvent.click(button(g.next));
    await waitFor(() => {
      expect(bar.getAttribute('aria-label')).toBe('Evaluation +2.5');
    });
  });

  it('shows a busy bar for a position the engine has not reached yet, and the answer when it does', async () => {
    let release: (() => void) | undefined;
    const slow = (): Engine => ({
      ...fakeEngine(),
      evaluate: (position, nodes) =>
        FEN.indexOf(position) === 0
          ? fakeEngine().evaluate(position, nodes)
          : new Promise((resolve) => {
              release = () => {
                resolve(fakeEngine().evaluate(position, nodes));
              };
            }),
    });
    openAnalysed(slow);
    fireEvent.click(engineSwitch());
    fireEvent.click(button(g.end));
    const bar = screen.getByTestId('advantage-bar');
    expect(bar.getAttribute('aria-busy')).toBe('true');
    await act(async () => {
      release?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(bar.getAttribute('aria-busy')).toBe('false');
    });
  });

  it('keeps what was found and stops the engines when the switch goes off, and remembers it', async () => {
    window.localStorage.setItem('mychess.engine', '1');
    const slow = (): Engine => ({
      ...fakeEngine(),
      evaluate: (position, nodes) =>
        FEN.indexOf(position) < 2
          ? fakeEngine().evaluate(position, nodes)
          : new Promise(() => undefined),
    });
    openAnalysed(slow);
    await screen.findByText('Analysing 1 of 3 moves');
    fireEvent.click(engineSwitch());
    expect(engineSwitch().getAttribute('aria-checked')).toBe('false');
    expect(window.localStorage.getItem('mychess.engine')).toBe('0');
    expect(button('1. e4, +0.2')).toBeDefined();
  });

  it('offers the engine switch off and shows no marks nor bar fill before a run', () => {
    openAnalysed();
    expect(engineSwitch().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('advantage-bar').getAttribute('aria-busy')).toBe(
      'true',
    );
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4', 'e5', '2. Nf3']);
    expect(screen.queryByRole('img', { name: g.graph })).toBeNull();
  });

  it('marks each move with its evaluation and labels the blunder', async () => {
    openAnalysed();
    await analyse();
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4+0.2', 'e5??+2.5', '2. Nf3+2.5']);
    expect(button('1. e4, +0.2')).toBeDefined();
    expect(button('e5, Blunder, +2.5')).toBeDefined();
    expect(button('2. Nf3, +2.5')).toBeDefined();
    const black = screen.getByRole('group', {
      name: MESSAGES.games.filters.black,
    });
    expect(black.textContent).toContain('1 blunder');
  });

  it('announces the end and puts the focus on the summary', async () => {
    openAnalysed();
    engineSwitch().focus();
    await analyse();
    expect(analysisSaid()).toBe(g.announce.done);
    // The focus moves in an effect after the announcement: wait for it, as a
    // loaded CI shard can assert before the effect runs (#519).
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('region', { name: g.summary.title }),
      );
    });
  });

  it('leaves the focus on a move the Player went to during the run', async () => {
    openAnalysed();
    fireEvent.click(engineSwitch());
    const move = button('e5');
    move.focus();
    await screen.findByRole('region', { name: g.summary.title });
    expect(document.activeElement).toBe(move);
  });

  it('lists the graph, the moves, then the summary and the credit', async () => {
    openAnalysed();
    await analyse();
    const follows = (first: Node, then: Node): boolean =>
      (first.compareDocumentPosition(then) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0;
    const steps = screen.getByRole('button', { name: g.next });
    const graph = screen.getByRole('img', { name: g.graph });
    const list = screen.getByRole('list', { name: g.moves });
    const summary = screen.getByRole('region', { name: g.summary.title });
    const credit = screen.getByRole('link', { name: /GPLv3/ });
    expect(follows(steps, graph)).toBe(true);
    expect(follows(graph, list)).toBe(true);
    expect(follows(list, summary)).toBe(true);
    expect(follows(summary, credit)).toBe(true);
  });

  it('says the engine could not be loaded when it never answered', async () => {
    openAnalysed(() => ({
      evaluate: () => Promise.reject(new Error('no engine file')),
      dispose: () => undefined,
    }));
    fireEvent.click(engineSwitch());
    expect(await screen.findAllByText(g.loadFailed)).toHaveLength(2);
    expect(analysisSaid()).toBe(g.loadFailed);
    expect(screen.queryByRole('button', { name: g.tryAgain })).toBeNull();
    expect(screen.queryByRole('link', { name: /GPLv3/ })).toBeNull();
    expect(button(g.next)).toBeDefined();
  });

  it('keeps what was analysed and offers Try again when the engine stops later', async () => {
    openAnalysed(() => ({
      evaluate: (position) =>
        FEN.indexOf(position) < 2
          ? fakeEngine().evaluate(position, 0)
          : Promise.reject(new Error('engine crashed')),
      dispose: () => undefined,
    }));
    fireEvent.click(engineSwitch());
    expect(
      await screen.findByRole('button', { name: g.tryAgain }),
    ).toBeDefined();
    expect(analysisSaid()).toBe(g.failed);
    expect(button('1. e4, +0.2')).toBeDefined();
  });

  it('shows the better move as a line and an arrow before the blunder', async () => {
    openAnalysed();
    await analyse();
    const board = screen.getByTestId('board');
    expect(board.getAttribute('data-shapes')).toBe('0');
    fireEvent.click(moveButton(/^1\. e4/));
    expect(
      screen.getByText(
        '1... e5: Blunder. Best was 1... g6 (+0.2): 1... g6 2. d4',
      ),
    ).toBeDefined();
    expect(board.getAttribute('data-shapes')).toBe('1');
    fireEvent.click(moveButton(/^e5/));
    expect(screen.queryByText(/Best was/)).toBeNull();
    expect(board.getAttribute('data-shapes')).toBe('0');
  });

  it('counts the moves analysed while the engine works', async () => {
    const slow = (): Engine => ({
      ...fakeEngine(),
      evaluate: (position) =>
        FEN.indexOf(position) < 2
          ? fakeEngine().evaluate(position, 0)
          : new Promise(() => undefined),
    });
    openAnalysed(slow);
    fireEvent.click(engineSwitch());
    expect(await screen.findByText('Analysing 1 of 3 moves')).toBeDefined();
    expect(engineSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('jumps to the move pressed on the graph', async () => {
    openAnalysed();
    await analyse();
    fireEvent.click(screen.getByTestId('graph-ply-2'));
    expect(fen()).toBe(FEN[2]);
  });

  it('says so where the browser cannot run the engine', () => {
    openAnalysed(() => {
      throw new Error('no WebAssembly');
    });
    fireEvent.click(engineSwitch());
    expect(analysisSaid()).toBe(g.unsupported);
  });
});

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

/** The summary and the done announcement are on screen, and nothing alarms. */
function expectAnalysisShown(): void {
  expect(
    screen.getByRole('group', { name: MESSAGES.games.filters.black }),
  ).toBeDefined();
  expect(analysisSaid()).toBe(g.announce.done);
  expect(screen.queryByRole('alert')).toBeNull();
}

describe('GameViewer saved analysis (R-289, R-291 to R-293)', () => {
  it('saves the finished analysis once, every position by ply', async () => {
    const save = saver();
    openAnalysed(fakeEngine, { save });
    await analyse();
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith(ID, SAVED);
    });
    fireEvent.click(button(g.next));
    await flush();
    expect(save).toHaveBeenCalledOnce();
  });

  it('sends a done analysis no more, even through a new save function', async () => {
    const save = saver();
    const again = openAnalysed(fakeEngine, { save });
    await analyse();
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    const later = saver();
    again(later);
    await flush();
    expect(later).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledOnce();
  });

  it('saves nothing for a run that stopped', async () => {
    const save = saver();
    const slow = (): Engine => ({
      ...fakeEngine(),
      evaluate: (position) =>
        FEN.indexOf(position) < 2
          ? fakeEngine().evaluate(position, 0)
          : new Promise(() => undefined),
    });
    openAnalysed(slow, { save });
    fireEvent.click(engineSwitch());
    await screen.findByText('Analysing 1 of 3 moves');
    fireEvent.click(engineSwitch());
    await flush();
    expect(engineSwitch().getAttribute('aria-checked')).toBe('false');
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps the analysis on screen, saying nothing more and not retrying, when the save fails', async () => {
    const save = vi.fn<Save>(() => Promise.reject(new Error('offline')));
    openAnalysed(fakeEngine, { save });
    await analyse();
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    await flush();
    expectAnalysisShown();
    expect(save).toHaveBeenCalledOnce();
  });

  it.each(['analysis.tooManySaves', 'analysis.alreadyAnalysed'])(
    'keeps the analysis on screen, saying nothing more and not retrying, when the save is refused (%s)',
    async (reason) => {
      const save = vi.fn<Save>(() =>
        Promise.resolve({ ok: false, refusal: { reason } }),
      );
      openAnalysed(fakeEngine, { save });
      await analyse();
      await waitFor(() => {
        expect(save).toHaveBeenCalledOnce();
      });
      await flush();
      expectAnalysisShown();
      expect(screen.queryByText(reason)).toBeNull();
      expect(save).toHaveBeenCalledOnce();
    },
  );

  it(`analyses a game of over ${String(SAVED_ANALYSIS_MAX_PLIES)} plies on screen but does not send it (R-292)`, async () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const moves = [
      ...Array.from({ length: SAVED_ANALYSIS_MAX_PLIES / 4 }, () => shuffle),
    ].flat();
    const long = gamePositions([...moves, 'e4']);
    expect(long).toHaveLength(SAVED_ANALYSIS_MAX_PLIES + 2);
    const save = saver();
    const level = (): Engine => ({
      evaluate: () =>
        Promise.resolve({ score: { kind: 'cp', cp: 0 }, best: [] }),
      dispose: () => undefined,
    });
    openAnalysed(level, { save, positions: long });
    fireEvent.click(engineSwitch());
    await screen.findByRole('region', { name: g.summary.title });
    await flush();
    expect(analysisSaid()).toBe(g.announce.done);
    expect(save).not.toHaveBeenCalled();
    // 1,200 plies take about 3.5 s here: the default 5 s fails on a loaded runner.
  }, 20_000);

  it('opens on a saved analysis: marks and summary at once, no Analyse, no note, no engine, no save', async () => {
    const openEngine = vi.fn<() => Engine>(fakeEngine);
    const save = saver();
    openAnalysed(openEngine, { save, saved: SAVED });
    expect(
      screen.getByRole('group', { name: MESSAGES.games.filters.black })
        .textContent,
    ).toContain('1 blunder');
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4+0.2', 'e5??+2.5', '2. Nf3+2.5']);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText(g.downloadNote)).toBeNull();
    expect(screen.getByRole('img', { name: g.graph })).toBeDefined();
    expect(document.activeElement).toBe(document.body);
    expect(analysisSaid()).toBe('');
    await flush();
    expect(openEngine).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
