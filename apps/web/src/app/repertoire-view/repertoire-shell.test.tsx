import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import {
  VARIATION_REFUSALS,
  moveKey,
  ok,
  refuse,
  START_KEY,
  type RepertoireGraph,
  type Standing,
} from '@mychess/chess';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  allVariations,
  variationRows,
  openVariation,
} from '../../../test/variation-list';
import { outOfOrder } from '../../../test/dom-order';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import { RepertoireShell, useBrowseView } from '.';
import type { RepertoireTraining } from '../../lib/repertoire-training';
import { pageTraining, standingsOnly } from './test-training';
import type { PanelBasis } from './repertoire-frame';

const ground = vi.hoisted(() => {
  const created: Config[] = [];
  return { created };
});

vi.mock('@lichess-org/chessground', () => ({
  Chessground: (_element: HTMLElement, config: Config) => {
    ground.created.push(config);
    return {
      set: vi.fn(),
      setShapes: vi.fn(),
      selectSquare: vi.fn(),
      destroy: vi.fn(),
      state: { drawable: { current: undefined } },
    };
  },
}));

const r = MESSAGES.repertoires;
const D4 = moveKey(START_KEY, 'd4');
const NOTE_LABEL = 'Coach note';
const CHANGES = 'Du nauji ėjimai';

interface ViewOptions {
  readonly graph?: RepertoireGraph;
  readonly said?: string;
  readonly onSquare?: (square: Key) => void;
  readonly byMove?: Readonly<Record<string, string>>;
  readonly kept?: ReadonlySet<string>;
  readonly training?: RepertoireTraining;
  readonly underComment?: ReactNode;
  readonly panelBasis?: PanelBasis;
  /** The variation the page opens on (a `?variation=` link). */
  readonly variationId?: string;
}

/** A read-only view built on the module, as a third view would build it. */
function View({
  graph = graphOf(LONDON),
  said,
  onSquare = vi.fn(),
  byMove = {},
  kept = new Set(),
  training,
  underComment,
  panelBasis,
  variationId,
}: ViewOptions): JSX.Element {
  const view = useBrowseView(graph, 'white', undefined, variationId);
  return (
    <RepertoireShell
      topBar={<h1>Londono sistema</h1>}
      name="Londono sistema"
      names={{ taxonomyNames: {}, distinctions: {} }}
      view={view}
      toolbar={<p>Įrankiai</p>}
      panel={{
        summary: {
          line: <p>Baltieji · 2 skyriai</p>,
          changes: <p>{CHANGES}</p>,
        },
        empty: <p>Skyrių nėra</p>,
        comment: { label: NOTE_LABEL },
        notes: {
          byMove,
          kind: 'coach',
          kept,
          render: (key) => (
            <p>{key === D4 ? 'Pastaba apie d4' : 'Kita pastaba'}</p>
          ),
        },
        training,
      }}
      underComment={underComment}
      panelBasis={panelBasis}
      {...(said === undefined
        ? {}
        : {
            drawing: {
              said,
              onSquare,
              onShapes: vi.fn(),
              onEscape: vi.fn(),
            },
          })}
    />
  );
}

/**
 * Renders the view, then opens its first variation, as most tests are about
 * a variation; `onList` leaves it on the variation list it opens on.
 */
function renderView(
  options: ViewOptions = {},
  { onList = false }: { readonly onList?: boolean } = {},
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <View {...options} />
    </NextIntlClientProvider>,
  );
  const graph = options.graph ?? graphOf(LONDON);
  if (!onList && graph.variations.length > 0) openVariation();
}

const forward = () => {
  fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
};

/** The board row in the bar under the board. */
function boardRow(): HTMLElement {
  const row = document.querySelector<HTMLElement>('[data-board-row]');
  if (row === null) throw new Error('no board row');
  return row;
}

const firstMove = (name = `1. d4, ${r.moves.hasComment}`) =>
  screen.getByRole('button', { name });

beforeEach(() => {
  ground.created.length = 0;
});

describe('RepertoireShell', () => {
  it('announces each step with its signs, as the move list writes it (R-268)', () => {
    renderView({ graph: graphOf('1. d4 $1 d5 $14 *') });
    const said = (text: string) =>
      screen.getByText(text, { selector: 'p.sr-only[aria-live="polite"]' });
    forward();
    expect(said('1. d4!')).toBeDefined();
    forward();
    expect(
      said(MESSAGES.repertoires.nav.endOfLine.replace('{move}', '1... d5 ⩲')),
    ).toBeDefined();
  });

  it('lays the top bar, the board, the toolbar and the panel out in one main landmark', () => {
    renderView();
    const main = within(screen.getByRole('main'));
    expect(
      main.getByRole('heading', { level: 1, name: 'Londono sistema' }),
    ).toBeDefined();
    expect(
      main.getByRole('application', { name: /Londono sistema/ }),
    ).toBeDefined();
    expect(main.getByText('Įrankiai')).toBeDefined();
    expect(main.getByRole('button', { name: r.nav.back })).toBeDefined();
  });

  it('puts the top bar once, over the board on a phone and first in the panel column on a desktop (spec, Header)', () => {
    renderView();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(outOfOrder([heading, screen.getByRole('application')])).toEqual([]);
    // The grid places it in the panel's column, in the row above the panel.
    const bar = heading.parentElement;
    expect(bar?.className).toContain('lg:col-start-2');
    expect(bar?.className).toContain('lg:row-start-1');
  });

  it('sizes the desktop board to the viewport less the bar under it, never wider than the room beside the 26rem panel (finding 7, R-253)', () => {
    renderView();
    const frame = screen.getByRole('application').closest('.lg\\:sticky');
    expect(frame?.className).toContain('lg:w-[var(--board)]');
    expect(screen.getByRole('main').className).toContain(
      'lg:[--board:min(calc(100dvh-3rem-var(--shell-chrome,0px)-var(--bar)),46rem,calc(100vw-var(--panel-w)-6rem))]',
    );
  });

  it('gives the desktop move list the panel’s room left, scrolling on its own, with no half-screen cap (Task 18)', () => {
    renderView();
    const moves = document.querySelector('[data-moves]');
    const classes = (moves?.getAttribute('class') ?? '').split(/\s+/u);
    expect(classes).toEqual(
      expect.arrayContaining([
        'lg:min-h-40',
        'lg:flex-1',
        'lg:overflow-y-auto',
      ]),
    );
    expect(classes).not.toContain('lg:max-h-[50dvh]');
  });

  it('puts the comment strip under the board row, before the scrolling panel (spec, Comment strip)', () => {
    renderView();
    const strip = screen.getByRole('region', { name: r.panel.intro });
    expect(
      outOfOrder([
        screen.getByRole('button', { name: r.nav.forward }),
        strip,
        screen.getByText(CHANGES),
      ]),
    ).toEqual([]);
  });

  it('keeps the one strip in its DOM place at every width, above the scroller, so Tab follows what is seen (sign-off)', () => {
    renderView();
    const strips = screen.getAllByRole('region', { name: r.panel.intro });
    expect(strips).toHaveLength(1);
    const strip = strips[0] ?? document.body;
    const scroller = document.querySelector('[data-panel-scroller]');
    const moves = document.querySelector<HTMLElement>('[data-moves]');
    if (scroller === null || moves === null) throw new Error('no panel');
    // The strip is its frame cell's one child; that cell is just above the scroller.
    expect(strip.parentElement?.childElementCount).toBe(1);
    expect(strip.parentElement?.nextElementSibling).toBe(scroller);
    // No CSS reorders the panel: the scroller is a box at every width.
    expect(scroller.className).not.toContain('contents');
    for (const node of [strip, moves, ...scroller.querySelectorAll('*')])
      expect(node.getAttribute('class') ?? '').not.toMatch(/(^|\s)lg:order-/);
  });

  it('keeps one row above the board: the summary is first in the panel’s scroller, before the changes and the variation list (sign-off)', () => {
    renderView({}, { onList: true });
    const summary = screen.getByText('Baltieji · 2 skyriai');
    const scroller = document.querySelector('[data-panel-scroller]');
    expect(scroller?.firstElementChild).toBe(summary);
    expect(
      outOfOrder([
        screen.getByRole('application'),
        summary,
        screen.getByText(CHANGES),
        screen.getByRole('list', { name: r.variations.title }),
      ]),
    ).toEqual([]);
  });

  it('gives the phone board the height first: a shrinking cell, the largest square in it (spec, Board height)', () => {
    renderView();
    const cell = screen.getByRole('application').closest('.lg\\:sticky');
    const cellClass = cell?.className ?? '';
    for (const name of [
      'grow-0',
      'shrink-[100]',
      'basis-[100vw]',
      'min-h-28',
      'justify-center',
      '[container-type:size]',
      'lg:basis-auto',
      'lg:[container-type:normal]',
    ])
      expect(cellClass).toContain(name);
    expect(cellClass).not.toMatch(/(^|\s)shrink-0(\s|$)/u);
    const square = cell?.firstElementChild;
    expect(square?.className).toContain('w-[min(100cqw,100cqh)]');
    expect(square?.className).toContain('lg:w-full');
    expect(square?.contains(screen.getByRole('application'))).toBe(true);
  });

  it('puts the board row and the builder row in the bar cell after the board, the strip and the panel in the panel cell (their budget is the frame’s test)', () => {
    renderView();
    const scroller = document.querySelector('[data-panel-scroller]');
    const cell = scroller?.parentElement;
    expect(scroller?.firstElementChild).toBe(
      screen.getByText('Baltieji · 2 skyriai'),
    );
    expect(
      cell?.contains(screen.getByRole('region', { name: r.panel.intro })),
    ).toBe(true);
    const bar = cell?.previousElementSibling;
    const forward = screen.getByRole('button', { name: r.nav.forward });
    expect(bar?.contains(forward)).toBe(true);
    expect(bar?.contains(screen.getByText('Įrankiai'))).toBe(true);
    expect(
      bar?.previousElementSibling?.contains(screen.getByRole('application')),
    ).toBe(true);
  });

  it('offers no "I know this", in the bar or under the moves, to a player who trains it (R-274)', () => {
    renderView({ training: pageTraining({}) });
    forward();
    expect(screen.queryByText('I know this')).toBeNull();
    expect(screen.queryByRole('button', { name: /Mark known/u })).toBeNull();
  });

  it('holds only the steps in the desktop bar while browsing: no current move, no opening (R-275)', () => {
    renderView();
    forward();
    const row = boardRow();
    expect(row.textContent).toBe('');
    expect(within(row).getAllByRole('button')).toHaveLength(3);
  });

  it('opens browsing at the variation root with its intro, and no notes there', () => {
    renderView();
    expect(
      within(screen.getByRole('region', { name: r.panel.intro })).getByText(
        'The London',
      ),
    ).toBeDefined();
    expect(screen.queryByText('Pastaba apie d4')).toBeNull();
  });

  it('shows the move and its comment in the strip, named by the view’s label, and the view’s notes in the panel', () => {
    renderView();
    forward();
    const strip = within(screen.getByRole('region', { name: NOTE_LABEL }));
    expect(strip.getByText('1. d4')).toBeDefined();
    expect(strip.getByText('Solid')).toBeDefined();
    expect(strip.queryByText('Pastaba apie d4')).toBeNull();
    expect(
      outOfOrder([
        screen.getByRole('region', { name: NOTE_LABEL }),
        screen.getByText('Pastaba apie d4'),
      ]),
    ).toEqual([]);
    expect(screen.getByText('Arrows: c1 to f4, green')).toBeDefined();
    forward();
    expect(screen.queryByRole('region', { name: NOTE_LABEL })).toBeNull();
    expect(screen.getByText('Kita pastaba')).toBeDefined();
  });

  it('puts what the view gives under the comment strip in the strip’s fixed slot, above the scroller (the coach note, #381 part 5)', () => {
    renderView({ underComment: <p>Trenerio pastaba</p> });
    forward();
    const under = screen.getByText('Trenerio pastaba');
    const scroller = document.querySelector('[data-panel-scroller]');
    expect(under.parentElement?.nextElementSibling).toBe(scroller);
    expect(
      outOfOrder([
        screen.getByRole('region', { name: NOTE_LABEL }),
        under,
        screen.getByText('Baltieji · 2 skyriai'),
      ]),
    ).toEqual([]);
  });

  it('keeps the owner’s standard panel by default and takes the view’s basis when given (height budget, #381 part 5)', () => {
    renderView();
    const panelOf = () =>
      document.querySelector('[data-panel-scroller]')?.parentElement
        ?.className ?? '';
    // Each less the rows in the bar's cell.
    expect(panelOf()).toContain('flex-[1_1_calc(16.5rem-var(--rows-out))]');
    cleanup();
    renderView({ panelBasis: 'noteStrip' });
    expect(panelOf()).toContain('flex-[1_1_calc(18.5rem-var(--rows-out))]');
  });

  it('has no typed-move field and no Type while browsing, only the steps (R-240)', () => {
    renderView();
    expect(screen.queryByLabelText(MESSAGES.board.moveInput.label)).toBeNull();
    expect(
      screen.queryByRole('button', { name: MESSAGES.board.moveInput.type }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: r.nav.forward })).toBeDefined();
  });

  it('takes no new move while browsing: a move the variation lacks is refused', () => {
    renderView();
    act(() => {
      ground.created.at(-1)?.movable?.events?.after?.('e2', 'e4', {
        premove: false,
      });
    });
    expect(screen.getByText(r.board.notInRepertoire)).toBeDefined();
    expect(screen.getByRole('region', { name: r.panel.intro })).toBeDefined();
  });

  it('says what drawing did when the view draws', () => {
    renderView({ said: 'Rodyklė nupiešta' });
    expect(screen.getByText('Rodyklė nupiešta')).toBeDefined();
  });

  it('passes the drawing handlers to the board', () => {
    const onSquare = vi.fn<(square: Key) => void>();
    renderView({ said: '', onSquare });
    act(() => {
      ground.created.at(-1)?.events?.select?.('e4');
    });
    expect(onSquare).toHaveBeenCalledWith('e4');
  });
});

/** A player who trains it, variation 1 learned 40% with 4 due. */
const TRAINS_C1 = pageTraining({}, undefined, {
  c1: {
    counts: { notStarted: 2, skipped: 0, due: 4, learned: 4 },
    mastered: false,
  },
});

describe('the panel on the variation list (R-275)', () => {
  it('opens on the summary, the changes and every variation, with no moves', () => {
    renderView({}, { onList: true });
    expect(variationRows()).toHaveLength(2);
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(screen.queryByRole('button', { name: r.variations.all })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('shows no steps and no intro strip, and the board takes no move', () => {
    renderView({}, { onList: true });
    expect(screen.queryByRole('button', { name: r.nav.forward })).toBeNull();
    expect(screen.queryByRole('region', { name: r.panel.intro })).toBeNull();
    // No piece has a square to go to, so the board takes no move.
    expect(ground.created.at(-1)?.movable?.dests?.size).toBe(0);
  });

  it('shows each variation’s progress to a player who trains it', () => {
    renderView({ training: TRAINS_C1 }, { onList: true });
    expect(
      within(variationRows()[0] ?? document.body).getByText(
        '40% learned · 4 due',
      ),
    ).toBeDefined();
  });

  it('opens a variation: All variations, its title and progress, then its moves; focus lands on the title', () => {
    renderView({ training: TRAINS_C1 }, { onList: true });
    openVariation(0);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.textContent).toMatch(/^Ch 1\/2 · /u);
    expect(document.activeElement).toBe(heading);
    const moves = document.querySelector('[data-moves]');
    if (moves === null) throw new Error('no move list');
    expect(
      outOfOrder([
        screen.getByText(CHANGES),
        screen.getByRole('button', { name: r.variations.all }),
        heading,
        screen.getByText('40% learned · 4 due'),
        moves,
      ]),
    ).toEqual([]);
    expect(screen.queryByRole('list', { name: r.variations.title })).toBeNull();
  });

  it('returns to the list on All variations, focus on the row of the variation it left', () => {
    renderView({}, { onList: true });
    openVariation(1);
    forward();
    allVariations();
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(document.activeElement).toBe(variationRows()[1]);
    openVariation(1);
    // The variation opens at its root again.
    expect(screen.getByRole('button', { name: r.nav.back })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('marks no row current on the first load, only the variation left once back', () => {
    renderView({}, { onList: true });
    for (const row of variationRows())
      expect(row.getAttribute('aria-current')).toBeNull();
    openVariation(1);
    allVariations();
    expect(
      variationRows().map((row) => row.getAttribute('aria-current')),
    ).toEqual([null, 'true']);
  });

  it('leaves focus alone when the page opens', () => {
    renderView({}, { onList: true });
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Back and Forward (R-277)', () => {
  const OPENED = { variationOpened: true };

  /** The browser moving to `url` in this page's history, as Back or Forward does. */
  function traverse(url: string, state: unknown = null): void {
    window.history.replaceState(state, '', url);
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
  }

  const here = () => `${window.location.pathname}${window.location.search}`;

  let back = vi.fn<() => void>();

  beforeEach(() => {
    window.history.replaceState(null, '', '/repertoires/r1');
    back = vi.fn<() => void>();
    vi.spyOn(window.history, 'back').mockImplementation(back);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opening a variation from the list adds a history entry naming it', () => {
    const push = vi.spyOn(window.history, 'pushState');
    renderView({}, { onList: true });
    expect(push).not.toHaveBeenCalled();
    openVariation(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(
      OPENED,
      '',
      '/repertoires/r1?variation=c2',
    );
    expect(here()).toBe('/repertoires/r1?variation=c2');
  });

  it('Back returns to the list as All variations does: path cleared, focus on the row left', () => {
    renderView({}, { onList: true });
    openVariation(1);
    forward();
    traverse('/repertoires/r1');
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(document.activeElement).toBe(variationRows()[1]);
    expect(variationRows()[1]?.getAttribute('aria-current')).toBe('true');
    // Forward reopens the variation, at its root.
    traverse('/repertoires/r1?variation=c2', OPENED);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(
      /^Ch 2\/2 · /u,
    );
    expect(screen.getByRole('button', { name: r.nav.back })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('Forward adds no entry of its own', () => {
    renderView({}, { onList: true });
    openVariation(0);
    traverse('/repertoires/r1');
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    traverse('/repertoires/r1?variation=c1', OPENED);
    expect(push).not.toHaveBeenCalled();
    // Only the test's own move of the URL.
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('All variations after opening one goes back in history, and shows the list at once', () => {
    renderView({}, { onList: true });
    openVariation(1);
    const replace = vi.spyOn(window.history, 'replaceState');
    allVariations();
    expect(back).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(document.activeElement).toBe(variationRows()[1]);
    // The browser's Back landing on the list changes nothing more.
    traverse('/repertoires/r1');
    expect(document.activeElement).toBe(variationRows()[1]);
  });

  it('a variation opened by a link sits on a list entry too: All variations goes back to it', () => {
    // A page this document never pushed a variation's entry for.
    window.history.replaceState(null, '', '/repertoires/r9?variation=c2');
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    renderView({ variationId: 'c2' }, { onList: true });
    expect(replace).toHaveBeenCalledWith({}, '', '/repertoires/r9');
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(
      OPENED,
      '',
      '/repertoires/r9?variation=c2',
    );
    expect(here()).toBe('/repertoires/r9?variation=c2');
    allVariations();
    expect(back).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-moves]')).toBeNull();
  });

  it('mounting afresh on its variation’s entry after Next’s refresh adds no entry, and marks it again', () => {
    renderView({}, { onList: true });
    openVariation(1);
    // The refresh rewrites the entry with Next's state only; the page,
    // keyed by version, mounts afresh on the variation.
    window.history.replaceState(
      { __NA: true },
      '',
      '/repertoires/r1?variation=c2',
    );
    cleanup();
    const push = vi.spyOn(window.history, 'pushState');
    renderView({ variationId: 'c2' }, { onList: true });
    expect(push).not.toHaveBeenCalled();
    expect(window.history.state).toEqual(OPENED);
    allVariations();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('All variations goes back even once Next’s refresh has rewritten the variation’s entry without its mark', () => {
    renderView({}, { onList: true });
    openVariation(1);
    window.history.replaceState(
      { __NA: true },
      '',
      '/repertoires/r1?variation=c2',
    );
    allVariations();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('marks the variation’s entry again on the next render after a refresh dropped it', () => {
    renderView({}, { onList: true });
    openVariation(1);
    window.history.replaceState(
      { __NA: true },
      '',
      '/repertoires/r1?variation=c2',
    );
    forward();
    // Next's patched replaceState copies its own keys back; jsdom has none.
    expect(window.history.state).toEqual(OPENED);
    expect(here()).toBe('/repertoires/r1?variation=c2');
  });

  it('goes back once only, however often All variations is pressed before the Back lands', () => {
    renderView({}, { onList: true });
    openVariation(0);
    allVariations();
    openVariation(1);
    allVariations();
    expect(back).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-moves]')).toBeNull();
    traverse('/repertoires/r1');
    expect(here()).toBe('/repertoires/r1');
  });

  it('a reload of a variation’s own entry adds none', () => {
    window.history.replaceState(OPENED, '', '/repertoires/r1?variation=c2');
    const push = vi.spyOn(window.history, 'pushState');
    renderView({ variationId: 'c2' }, { onList: true });
    expect(push).not.toHaveBeenCalled();
    expect(here()).toBe('/repertoires/r1?variation=c2');
  });

  it('marks each entry afresh, as Next writes its own state onto the one it is given', () => {
    const original = window.history.pushState.bind(window.history);
    const given: unknown[] = [];
    vi.spyOn(window.history, 'pushState').mockImplementation(
      (data: unknown, unused: string, url?: string | URL | null) => {
        given.push(structuredClone(data));
        if (typeof data === 'object' && data !== null)
          Object.assign(data, { __NA: true });
        original(data, unused, url);
      },
    );
    renderView({}, { onList: true });
    openVariation(0);
    allVariations();
    traverse('/repertoires/r1');
    openVariation(1);
    expect(given).toEqual([OPENED, OPENED]);
  });

  it('a variation opened before All variations’ Back lands is pushed over the list entry, not lost to it', () => {
    renderView({}, { onList: true });
    openVariation(0);
    allVariations();
    const push = vi.spyOn(window.history, 'pushState');
    openVariation(1);
    // The URL waits for the browser's Back.
    expect(push).not.toHaveBeenCalled();
    // The Back lands on the variation's own entry, still naming it.
    traverse('/repertoires/r1');
    expect(push).toHaveBeenCalledWith(
      OPENED,
      '',
      '/repertoires/r1?variation=c2',
    );
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(
      /^Ch 2\/2 · /u,
    );
    expect(here()).toBe('/repertoires/r1?variation=c2');
  });

  it('drops a ?variation= the view does not open, so Back never lands on it', () => {
    window.history.replaceState(null, '', '/repertoires/r1?variation=c9');
    renderView({}, { onList: true });
    expect(here()).toBe('/repertoires/r1');
  });

  it('a Back to a variation gone since lands on the list', () => {
    renderView({}, { onList: true });
    openVariation(0);
    traverse('/repertoires/r1?variation=c9', OPENED);
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(here()).toBe('/repertoires/r1');
  });

  it('ignores the history of another page', () => {
    renderView({}, { onList: true });
    openVariation(0);
    traverse('/repertoires');
    expect(document.querySelector('[data-moves]')).not.toBeNull();
  });
});

describe('the panel', () => {
  it('shows the strip, then the summary line, the changes, the variation’s heading, the moves and the move’s notes in that order', () => {
    renderView();
    forward();
    expect(
      outOfOrder([
        screen.getByRole('region', { name: NOTE_LABEL }),
        screen.getByText('Baltieji · 2 skyriai'),
        screen.getByText(CHANGES),
        screen.getByRole('heading', { level: 2 }),
        firstMove(),
        screen.getByText('Pastaba apie d4'),
      ]),
    ).toEqual([]);
  });

  it('marks the moves carrying the view’s notes with their kind', () => {
    renderView({ byMove: { [D4]: 'Pirmiau Nf3' } });
    expect(
      firstMove(`1. d4, ${r.moves.hasComment}, ${r.moves.hasCoachNote}`),
    ).toBeDefined();
  });

  it('marks the moves carrying a kept coach note too', () => {
    renderView({ kept: new Set([D4]) });
    expect(
      firstMove(`1. d4, ${r.moves.hasComment}, ${r.moves.hasKeptCoachNote}`),
    ).toBeDefined();
  });

  it('puts the move’s notes under the move list', () => {
    renderView({ training: pageTraining({}) });
    forward();
    const moves = document.querySelector('[data-moves]');
    if (moves === null) throw new Error('no move list');
    expect(outOfOrder([moves, screen.getByText('Pastaba apie d4')])).toEqual(
      [],
    );
  });

  it('shows the view’s empty state and no moves in a repertoire without variations', () => {
    renderView({ graph: { side: 'white', variations: [], moves: [] } });
    expect(screen.getByText('Skyrių nėra')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^1\. d4/ })).toBeNull();
  });
});

const tc = MESSAGES.training.variation;

const NO_PROGRESS: Standing = {
  counts: { notStarted: 8, skipped: 0, due: 0, learned: 0 },
  mastered: false,
};

/** A player who trains it: variation c1 to start with 5 new moves, c2 refused today. */
const LEARNS_C1 = pageTraining({
  learnStates: {
    c1: ok({ kind: 'start', count: 5 }),
    c2: refuse(VARIATION_REFUSALS.noneLeftToday),
  },
});

describe('Learn variation (R-272, R-275)', () => {
  it('starts the desktop bar, the steps ending it at its right edge, and sits under the move list below lg, before the move’s notes', () => {
    renderView({ training: LEARNS_C1 });
    forward();
    const links = screen.getAllByRole('link', { name: 'Learn variation (5)' });
    expect(links).toHaveLength(2);
    const [inBar, underMoves] = links;
    expect(boardRow().contains(inBar ?? null)).toBe(true);
    // The bar's copy is the frame's desktop-only action.
    expect(inBar?.closest('.lg\\:block')?.className).toContain('hidden');
    expect(
      outOfOrder([
        inBar ?? document.body,
        screen.getByRole('button', { name: r.nav.forward }),
      ]),
    ).toEqual([]);
    expect(underMoves?.closest('.lg\\:hidden')).not.toBeNull();
    const moves = document.querySelector('[data-moves]');
    if (moves === null) throw new Error('no move list');
    expect(
      outOfOrder([
        moves,
        underMoves ?? document.body,
        screen.getByText('Pastaba apie d4'),
      ]),
    ).toEqual([]);
  });

  it('is the open variation’s: unavailable with its reason in a variation that may not start', () => {
    renderView({ training: LEARNS_C1 }, { onList: true });
    openVariation(1);
    const buttons = screen.getAllByRole('button', { name: tc.learnPlain });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
      const reason = button.getAttribute('aria-describedby') ?? '';
      expect(document.getElementById(reason)?.textContent).toBe(
        tc.noneLeftToday,
      );
    }
    expect(screen.queryByRole('link', { name: /Learn variation/u })).toBeNull();
  });

  it('is absent on the variation list, whose rows leave the day’s limit to the summary', () => {
    renderView({ training: LEARNS_C1 }, { onList: true });
    expect(screen.queryByRole('link', { name: /Learn variation/u })).toBeNull();
    expect(screen.queryByRole('button', { name: tc.learnPlain })).toBeNull();
    expect(screen.queryByText(tc.noneLeftToday)).toBeNull();
    // The bar keeps its row, empty and without a surface.
    expect(boardRow().textContent).toBe('');
    expect(boardRow().parentElement?.className).not.toContain('lg:bg-surface');
  });

  it('is absent for a viewer who does not train it, and while paused (R-46)', () => {
    renderView();
    expect(screen.queryByText(/Learn variation/u)).toBeNull();
    cleanup();
    renderView({ training: standingsOnly(NO_PROGRESS) });
    expect(screen.queryByText(/Learn variation/u)).toBeNull();
  });
});
