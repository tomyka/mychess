import { cleanup, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RepertoireFrame } from './repertoire-frame';

/**
 * Each cell's content is a labelled paragraph, so the test finds the cell
 * the frame put it in. jsdom does not lay out: only the layout rules an
 * owner ruling fixes (R-253, R-265, R-275) are asserted through the
 * classes that carry them (#461); the measurements are the E2E suite's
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
  } = {},
): HTMLElement {
  render(
    <RepertoireFrame
      busy={optional.busy}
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
  it('is, on a desktop, a two-column grid as high as the board and the bar under it, so the card ends level with the bar (R-265)', () => {
    const main = renderFrame();
    expect(classesOf(main)).toEqual(
      expect.arrayContaining([
        'lg:grid',
        // The board, the bar with its gap, and the page's padding.
        'lg:h-[calc(var(--board)+var(--bar)+3rem)]',
        'lg:grid-rows-[auto_minmax(0,1fr)]',
      ]),
    );
    expect(main.hasAttribute('data-builder')).toBe(false);
    expect(main.hasAttribute('data-building')).toBe(false);
    expect(main.getAttribute('aria-busy')).toBeNull();
  });

  it('draws the desktop card first, hidden from assistive technology', () => {
    const main = renderFrame();
    expect(main.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });

  it('puts the top bar and the board’s cell straight in the frame', () => {
    const main = renderFrame();
    expect(cellOf('top bar').parentElement).toBe(main);
    expect(cellOf('board').parentElement?.parentElement).toBe(main);
  });

  it('keeps the rows and the scroller in one panel cell: the status line, the comment strip, then the scroller', () => {
    const main = renderFrame({ comment: true });
    const scroller = document.querySelector('[data-panel-scroller]');
    const panel = scroller?.parentElement;
    expect(panel?.parentElement).toBe(main);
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

  it('keeps the builder row’s room in the bar in Edit mode with no builder row (the variation list); the phone budget is as without the row', () => {
    const main = renderFrame({ boardRow: false, building: true });
    expect(main.hasAttribute('data-building')).toBe(true);
    expect(main.hasAttribute('data-builder')).toBe(false);
    const room = document.querySelector('[data-builder-room]');
    expect(room?.getAttribute('aria-hidden')).toBe('true');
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

  it('puts the board row and the builder row in one bar cell right after the board: between board and panel on a phone, a surface under the board on a desktop (R-253)', () => {
    const main = renderFrame({ builderRow: true });
    const boardCell = cellOf('board').parentElement;
    const bar = boardCell?.nextElementSibling;
    expect(bar?.parentElement).toBe(main);
    expect(bar?.nextElementSibling?.contains(cellOf('scroller'))).toBe(true);
    expect(bar?.textContent).toBe('board rowbuilder row');
    expect(classesOf(bar)).toEqual(
      expect.arrayContaining([
        'lg:col-start-1',
        'lg:row-start-1',
        'lg:row-span-2',
        'lg:self-start',
        // Directly under the board, 12px below it, as wide as it.
        'lg:mt-[calc(var(--board)+0.75rem)]',
        'lg:w-[var(--board)]',
      ]),
    );
  });

  it('starts the board row with the bar’s action, on a desktop only (R-275), before the steps in reading order', () => {
    renderFrame({ barAction: true });
    const start = cellOf('bar action');
    expect(classesOf(start)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block']),
    );
    // In the DOM before the steps: no CSS order moves it.
    expect(start.nextElementSibling?.textContent).toBe('board row');
    expect(start.previousElementSibling).toBeNull();
    for (const cell of [start, cellOf('board row')])
      expect(classesOf(cell).some((c) => /(^|:)order-/u.test(c))).toBe(false);
  });

  it('has no action slot without one', () => {
    renderFrame();
    expect(cellOf('board row').previousElementSibling).toBeNull();
  });

  it('gives the panel cell the standard basis, or the note strip’s where one sits under the comment (height budget, #381 part 5)', () => {
    renderFrame();
    const panelOf = () =>
      document.querySelector('[data-panel-scroller]')?.parentElement;
    expect(panelOf()?.dataset['panelBasis']).toBe('standard');
    cleanup();
    render(
      <RepertoireFrame
        panelBasis="noteStrip"
        topBar={null}
        board={null}
        boardRow={null}
        status={null}
        scroller={null}
      />,
    );
    expect(panelOf()?.dataset['panelBasis']).toBe('noteStrip');
  });

  it('fills the rest of the panel with the scroller', () => {
    renderFrame();
    expect(cellOf('scroller').hasAttribute('data-panel-scroller')).toBe(true);
  });

  it('puts what is outside the cells (live regions) after them, and marks a loading page busy', () => {
    const main = renderFrame({ busy: true });
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.lastElementChild?.textContent).toBe('live');
  });
});
