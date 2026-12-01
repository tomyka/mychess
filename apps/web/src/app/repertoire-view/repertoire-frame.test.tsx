import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RepertoireFrame, type PanelBasis } from './repertoire-frame';

/**
 * Each cell's content is a labelled paragraph, so the test finds the cell
 * the frame put it in. jsdom does not lay out, so the budget is asserted
 * through the classes that carry it; the measurements are the E2E suite's
 * and the slice's own (docs/design/repertoire-screen.md, Board height).
 */
function renderFrame(
  optional: {
    /** False: the view has no board row (the variation list). */
    boardRow?: boolean;
    builderRow?: boolean;
    building?: boolean;
    barAction?: boolean;
    comment?: boolean;
    busy?: boolean;
    panelBasis?: PanelBasis;
  } = {},
): HTMLElement {
  render(
    <RepertoireFrame
      busy={optional.busy}
      panelBasis={optional.panelBasis}
      topBar={<p>top bar</p>}
      board={<p>board</p>}
      boardRow={optional.boardRow === false ? null : <p>board row</p>}
      builderRow={optional.builderRow === true ? <p>builder row</p> : null}
      building={optional.building}
      barAction={optional.barAction === true ? <p>bar action</p> : null}
      status={<p>status</p>}
      comment={optional.comment === true ? <p>comment</p> : null}
      scroller={<p>scroller</p>}
    >
      <p>live</p>
    </RepertoireFrame>,
  );
  return screen.getByRole('main');
}

const cellOf = (text: string): HTMLElement => {
  const cell = screen.getByText(text).parentElement;
  if (cell === null) throw new Error(`no cell for ${text}`);
  return cell;
};

const classesOf = (element: Element | null | undefined): readonly string[] =>
  (element?.getAttribute('class') ?? '').split(/\s+/u);

describe('RepertoireFrame', () => {
  it('is a viewport-high column on a phone and, on a desktop, a two-column grid as high as the board and the bar under it, so the card ends level with the bar and the page never scrolls (Task 18, R-265)', () => {
    const main = renderFrame();
    const classes = classesOf(main);
    expect(classes).not.toContain(
      'lg:h-[calc(100dvh-var(--shell-chrome,0px))]',
    );
    expect(classes).toEqual(
      expect.arrayContaining([
        'flex',
        'flex-col',
        'h-[calc(100dvh-var(--shell-chrome,0px))]',
        'lg:grid',
        // The board, the bar with its gap, and the page's padding.
        'lg:h-[calc(var(--board)+var(--bar)+3rem)]',
        // Each measure named once: the panel, wider than the token (R-256),
        // the builder row, and what of the phone budget the bar's cell holds.
        '[--panel-w:26rem]',
        '[--builder-h:3.25rem]',
        '[--rows-out:3.75rem]',
        'data-builder:[--rows-out:calc(3.75rem+var(--builder-h))]',
        'lg:grid-cols-[auto_var(--panel-w)]',
        'lg:grid-rows-[auto_minmax(0,1fr)]',
        // The board's side: the height less the bar under it, the cap, or
        // the width beside the panel (Task 18, no sideways scroll).
        'lg:[--bar:4.5rem]',
        'lg:data-building:[--bar:calc(4.5rem+var(--builder-h))]',
        'lg:[--board:min(calc(100dvh-3rem-var(--shell-chrome,0px)-var(--bar)),46rem,calc(100vw-var(--panel-w)-6rem))]',
      ]),
    );
    // No measure written out where a name exists for it.
    for (const name of classes.filter((c) => !c.startsWith('[--')))
      expect(name).not.toMatch(/26rem|3\.25rem/u);
    expect(main.hasAttribute('data-builder')).toBe(false);
    expect(main.hasAttribute('data-building')).toBe(false);
    expect(classes).not.toContain('lg:h-auto');
    expect(classes).not.toContain('lg:grid-rows-[auto_1fr]');
    expect(main.getAttribute('aria-busy')).toBeNull();
  });

  it('draws the desktop card first, behind the top bar and the panel', () => {
    const main = renderFrame();
    const card = main.firstElementChild;
    expect(card?.getAttribute('aria-hidden')).toBe('true');
    expect(classesOf(card)).toEqual(
      expect.arrayContaining([
        'hidden',
        'lg:block',
        'lg:col-start-2',
        'lg:row-span-2',
        'lg:bg-surface',
      ]),
    );
  });

  it('puts the top bar in one row over the board on a phone, the card’s first row on a desktop', () => {
    const main = renderFrame();
    const cell = cellOf('top bar');
    expect(cell.parentElement).toBe(main);
    expect(classesOf(cell)).toEqual(
      expect.arrayContaining([
        'shrink-0',
        'px-gutter',
        'py-1',
        'lg:col-start-2',
        'lg:row-start-1',
        'lg:px-4',
        'lg:pt-4',
        'lg:pb-3',
      ]),
    );
  });

  it('gives the phone board the height first: a shrinking size container, the largest square in it, sticky beside the panel on a desktop', () => {
    const main = renderFrame();
    const square = cellOf('board');
    expect(classesOf(square)).toEqual(
      expect.arrayContaining(['w-[min(100cqw,100cqh)]', 'lg:w-full']),
    );
    const cell = square.parentElement;
    expect(cell?.parentElement).toBe(main);
    expect(classesOf(cell)).toEqual(
      expect.arrayContaining([
        'grow-0',
        'shrink-[100]',
        'basis-[100vw]',
        'min-h-28',
        '[container-type:size]',
        'lg:sticky',
        'lg:row-span-2',
        'lg:w-[var(--board)]',
      ]),
    );
    expect(classesOf(cell)).not.toContain('shrink-0');
  });

  it('keeps the rows and the scroller in one panel cell that holds 16.5rem less the rows outside it, so stepping never resizes the board', () => {
    const main = renderFrame({ comment: true });
    const scroller = document.querySelector('[data-panel-scroller]');
    const panel = scroller?.parentElement;
    expect(panel?.parentElement).toBe(main);
    expect(classesOf(panel)).toEqual(
      expect.arrayContaining([
        // 16.5rem under the board, less the rows in the bar's cell.
        'flex-[1_1_calc(16.5rem-var(--rows-out))]',
        'min-h-0',
        'flex-col',
        'lg:col-start-2',
        'lg:row-start-2',
        // The card's second row, all of it and no more (Task 18).
        'lg:self-stretch',
        'lg:overflow-hidden',
      ]),
    );
    // Status line, comment strip, then the scroller.
    expect(
      [...(panel?.children ?? [])].map((cell) => cell.textContent),
    ).toEqual(['status', 'comment', 'scroller']);
  });

  it('marks the frame in Edit mode, so the panel basis drops the builder row too and the desktop bar grows by it', () => {
    const main = renderFrame({ builderRow: true, comment: true });
    expect(main.hasAttribute('data-builder')).toBe(true);
    expect(main.hasAttribute('data-building')).toBe(true);
    expect(document.querySelector('[data-builder-room]')).toBeNull();
  });

  it('keeps the desktop bar its Edit-mode height with no builder row (the variation list), so the board keeps its size between the list and a variation; the phone budget is as without the row', () => {
    const main = renderFrame({ boardRow: false, building: true });
    expect(main.hasAttribute('data-building')).toBe(true);
    expect(main.hasAttribute('data-builder')).toBe(false);
    const room = document.querySelector('[data-builder-room]');
    expect(room?.getAttribute('aria-hidden')).toBe('true');
    expect(classesOf(room)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block', 'lg:h-[var(--builder-h)]']),
    );
    expect(
      room?.parentElement?.contains(document.querySelector('[data-board-row]')),
    ).toBe(true);
  });

  it('keeps the board row’s height with nothing in it (the variation list), 60px on a phone and 44px on a desktop, so neither board resizes and the card stays level with the bar (R-265)', () => {
    renderFrame({ boardRow: false });
    const row = document.querySelector('[data-board-row]');
    expect(classesOf(row)).toEqual(
      expect.arrayContaining(['min-h-15', 'py-2', 'lg:min-h-touch', 'lg:py-0']),
    );
    expect(row?.textContent).toBe('');
  });

  it('draws no surface under the board while the view has no board row: the bar keeps its height, not an empty card (the variation list)', () => {
    for (const building of [false, true]) {
      const { unmount } = render(
        <RepertoireFrame
          topBar={null}
          board={null}
          boardRow={null}
          building={building}
          status={null}
          scroller={null}
        />,
      );
      const bar = document.querySelector('[data-board-row]')?.parentElement;
      const classes = classesOf(bar);
      for (const surface of [
        'lg:bg-surface',
        'lg:shadow-card',
        'lg:rounded-card',
      ])
        expect(classes).not.toContain(surface);
      // Its padding stays, so its height does.
      expect(classes).toContain('lg:p-2');
      unmount();
    }
  });

  it('puts the board row and the builder row in one bar cell right after the board: between board and panel on a phone, a surface under the board on a desktop (R-253)', () => {
    const main = renderFrame({ builderRow: true });
    const boardCell = cellOf('board').parentElement;
    const bar = boardCell?.nextElementSibling;
    expect(bar?.parentElement).toBe(main);
    expect(bar?.nextElementSibling?.contains(cellOf('scroller'))).toBe(true);
    expect(bar?.textContent).toBe('board rowbuilder row');
    expect(classesOf(bar)).toEqual(
      expect.arrayContaining([
        'shrink-0',
        'lg:col-start-1',
        'lg:row-start-1',
        'lg:row-span-2',
        'lg:self-start',
        // Directly under the board, 12px below it, as wide as it.
        'lg:mt-[calc(var(--board)+0.75rem)]',
        'lg:w-[var(--board)]',
        'lg:p-2',
        'lg:bg-surface',
        'lg:rounded-card',
        'lg:shadow-card',
      ]),
    );
  });

  it('starts the board row with the bar’s action, on a desktop only, so the steps end at the bar’s right edge however its words wrap; the action gives way, the steps never shrink', () => {
    renderFrame({ barAction: true });
    const start = cellOf('bar action');
    expect(classesOf(start)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block', 'min-w-0']),
    );
    expect(classesOf(start)).not.toContain('shrink-0');
    // In the DOM before the steps: no CSS order moves it.
    expect(start.nextElementSibling?.textContent).toBe('board row');
    expect(start.previousElementSibling).toBeNull();
    for (const cell of [start, cellOf('board row')])
      expect(classesOf(cell).some((c) => /(^|:)order-/u.test(c))).toBe(false);
    expect(classesOf(cellOf('board row'))).not.toContain('lg:min-w-0');
  });

  it('has no action slot without one', () => {
    renderFrame();
    expect(cellOf('board row').previousElementSibling).toBeNull();
  });

  it('gives the panel cell 18.5rem (less the rows outside it) where a note strip sits under the comment, and only there (height budget, #381 part 5)', () => {
    renderFrame({ comment: true, panelBasis: 'noteStrip' });
    const panel = document.querySelector(
      '[data-panel-scroller]',
    )?.parentElement;
    expect(classesOf(panel)).toContain(
      'flex-[1_1_calc(18.5rem-var(--rows-out))]',
    );
    expect(classesOf(panel)).not.toContain(
      'flex-[1_1_calc(16.5rem-var(--rows-out))]',
    );
  });

  it('sizes the board row at 60px on a phone (a 44px field and 8px above and below) and keeps the rows from shrinking', () => {
    renderFrame({ builderRow: true, comment: true });
    // The board row's content sits in a growing box beside the end slot.
    const boardRow = cellOf('board row').parentElement;
    expect(classesOf(cellOf('board row'))).toContain('lg:flex-1');
    // In the bar on a desktop: no padding of its own, the bar's 8px around it.
    expect(classesOf(boardRow)).toEqual(
      expect.arrayContaining([
        'shrink-0',
        'px-gutter',
        'py-2',
        'min-h-15',
        'lg:min-h-touch',
        'lg:px-0',
        'lg:py-0',
        'lg:flex',
        'lg:items-center',
      ]),
    );
    // The builder row 8px under the board row in the bar (3.25rem with it).
    expect(classesOf(cellOf('builder row'))).toEqual(
      expect.arrayContaining([
        'shrink-0',
        'px-gutter',
        'pb-2',
        'lg:px-0',
        'lg:pb-0',
        'lg:pt-2',
      ]),
    );
    expect(classesOf(cellOf('status'))).toEqual(
      expect.arrayContaining(['shrink-0', 'px-gutter', 'lg:px-0', 'lg:mb-3']),
    );
    expect(classesOf(cellOf('comment'))).toEqual(
      expect.arrayContaining(['shrink-0', 'lg:mb-4']),
    );
  });

  it('hides the builder row and the strip’s cells when they are empty, so they add no room', () => {
    renderFrame();
    const bar = cellOf('board row').parentElement?.parentElement;
    const panel = document.querySelector(
      '[data-panel-scroller]',
    )?.parentElement;
    const empty = [...(bar?.children ?? []), ...(panel?.children ?? [])].filter(
      (cell) => cell.childElementCount === 0,
    );
    expect(empty).toHaveLength(2);
    for (const cell of empty) expect(classesOf(cell)).toContain('empty:hidden');
  });

  it('fills the rest of the panel with the scroller at every width, so the desktop move list takes the room left (Task 18)', () => {
    renderFrame();
    const scroller = cellOf('scroller');
    expect(scroller.hasAttribute('data-panel-scroller')).toBe(true);
    const classes = classesOf(scroller);
    expect(classes).toEqual(
      expect.arrayContaining([
        'flex-1',
        'min-h-0',
        'overflow-y-auto',
        'px-gutter',
        'pt-2',
        'pb-3',
        'gap-3',
        'lg:p-0',
        'lg:gap-4',
        // Room for focus rings the scroller would clip, the content kept
        // where it was (UX sign-off, #425).
        'lg:-mx-1',
        'lg:px-1',
      ]),
    );
    expect(classes).not.toContain('lg:flex-none');
    expect(classes).not.toContain('lg:overflow-visible');
  });

  it('puts what is outside the cells (live regions) after them, and marks a loading page busy', () => {
    const main = renderFrame({ busy: true });
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.lastElementChild?.textContent).toBe('live');
  });
});
