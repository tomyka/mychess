// The repertoire page's frame (spec, Header and Board): every cell of the
// page's layout, shared by the page and its loading state so the board does
// not jump when the page arrives. On a phone one column: the one-row top
// bar, the board (which gives up height first, so the panel keeps its
// room), the board bar (the board row and the builder row), then the panel.
// On a desktop a grid: the board on the left over both rows with the bar
// under it, and on the right the top bar in the first row and the panel in
// the second, on one card, so the header's top is level with the board's
// and the card's bottom with the bar's (R-265).
import type { JSX, ReactNode } from 'react';

/**
 * The page, which never scrolls (Task 18). On a phone a column, the
 * viewport less the shell's chrome. On a desktop the two-column grid, as
 * high as the board, the bar under it and the page's padding (R-265):
 * the viewport less the chrome when the board is height-bound, less when
 * it is width-bound, so the card, whose panel row takes the height the
 * top bar leaves, always ends level with the bar.
 *
 * It names each measure once, as a custom property, for every rule that
 * uses it:
 * - `--panel-w` 26rem, the desktop panel on this page, wider than
 *   `--spacing-panel`, so the inline move list and the variation name have
 *   room (R-256): the grid's column and the board's width cap.
 * - `--builder-h` 3.25rem, the builder row with its 8px (Edit mode), at
 *   every width: in the desktop bar and out of the phone panel.
 * - `--rows-out`, what of the phone budget sits in the bar's cell rather
 *   than the panel: the board row (60px), plus the builder row in Edit mode.
 * - `--bar`, the desktop bar with its 12px gap: a 44px row and 16px of
 *   padding, 4.5rem, plus the builder row in Edit mode, whether the open
 *   view has one or not (`data-building`): the variation list has none, and
 *   the board keeps its size between the list and a variation.
 * - `--board`, the desktop board's side, shared by its cell and the bar:
 *   the viewport's height less the page's padding (3rem), the shell's
 *   chrome and the bar, at most 46rem, and never wider than the viewport
 *   less the panel, the gap and the side padding (6rem), so 1024px does
 *   not scroll sideways. At 1280x800: 800 - 48 - 56 - 72 = 624px, and the
 *   grid 624 + 72 + 48 = 744px, the viewport less the chrome; at 1024x768
 *   the board is width-bound, 512px, and the grid 632px.
 */
const GRID =
  'flex h-[calc(100dvh-var(--shell-chrome,0px))] flex-col [--builder-h:3.25rem] [--panel-w:26rem] [--rows-out:3.75rem] data-builder:[--rows-out:calc(3.75rem+var(--builder-h))] lg:grid lg:h-[calc(var(--board)+var(--bar)+3rem)] lg:grid-cols-[auto_var(--panel-w)] lg:grid-rows-[auto_minmax(0,1fr)] lg:items-start lg:justify-center lg:gap-x-8 lg:px-gutter-wide lg:py-6 lg:[--bar:4.5rem] lg:data-building:[--bar:calc(4.5rem+var(--builder-h))] lg:[--board:min(calc(100dvh-3rem-var(--shell-chrome,0px)-var(--bar)),46rem,calc(100vw-var(--panel-w)-6rem))]';

/**
 * The desktop card behind the top bar and the panel, one surface for both
 * rows; drawn first, so both paint over it. Nothing on a phone.
 */
const CARD =
  'hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:self-stretch lg:rounded-card lg:bg-surface lg:shadow-card';

/**
 * The top bar's cell: one row over the board on a phone, in the page's
 * gutter; the card's first row on a desktop.
 */
const TOP_BAR_CELL =
  'shrink-0 px-gutter py-1 lg:col-start-2 lg:row-start-1 lg:px-4 lg:pt-4 lg:pb-3';

/**
 * The board's cell. Below `lg` (spec, Board height) it starts as tall as
 * the screen is wide and gives up height first: it shrinks 100 times
 * faster than the panel, down to 7rem, and is a size container, so the
 * board in it (BOARD_SQUARE) is the largest square that fits, centred.
 * On a desktop it spans both rows, sticky should the page ever scroll
 * (it does not, Task 18), `--board` wide (GRID; finding 7, #323).
 */
const BOARD_CELL =
  'flex min-h-28 shrink-[100] grow-0 basis-[100vw] justify-center [container-type:size] lg:sticky lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:top-[calc(var(--shell-chrome,0px)+1.5rem)] lg:block lg:w-[var(--board)] lg:basis-auto lg:[container-type:normal]';

/** The board in its cell: the largest square the phone cell holds; the cell's width on a desktop. */
const BOARD_SQUARE = 'w-[min(100cqw,100cqh)] lg:w-full';

/**
 * The board bar's cell (R-253): the board row, then the builder row. On a
 * phone it sits between the board and the panel, where those rows always
 * were. On a desktop it shares the board's grid area, starting 12px under
 * the board (its side plus 0.75rem), as wide as the board; GRID's `--bar`
 * is its height with that gap.
 */
const BAR_CELL =
  'shrink-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-[calc(var(--board)+0.75rem)] lg:w-[var(--board)] lg:self-start lg:p-2';

/**
 * The desktop bar's surface, while it holds a board row: the variation list
 * has none, and an empty card would read as something missing; the bar
 * keeps its height without it.
 */
const BAR_SURFACE = 'lg:rounded-card lg:bg-surface lg:shadow-card';

/**
 * The panel's cell: the rows under the bar and the scroller. Below `lg`
 * it starts at its basis and keeps it while the board shrinks; the strip
 * and the status line live here, so stepping through moves never resizes
 * the board. On a desktop the card's second row, all of its height and no
 * more: the scroller in it takes what the rows leave (Task 18).
 */
const PANEL_CELL =
  'flex min-h-0 flex-col lg:col-start-2 lg:row-start-2 lg:self-stretch lg:overflow-hidden lg:px-4 lg:pb-4';

/**
 * The panel cell's basis below `lg`, which sets the phone board's cap:
 * `standard` 16.5rem under the board (the board row 60px, a one-line
 * comment 36px, the scroller 168px); `noteStrip` 18.5rem where a 44px note
 * strip sits under the comment, the coach's shared view
 * (docs/design/coach-shared-repertoire.md, Height budget). The board row,
 * and in Edit mode the builder row, are in the bar's cell, so the panel's
 * own basis is that less them (GRID's `--rows-out`): the phone budget is
 * unchanged.
 */
export type PanelBasis = 'standard' | 'noteStrip';

const PANEL_BASIS: Readonly<Record<PanelBasis, string>> = {
  standard: 'flex-[1_1_calc(16.5rem-var(--rows-out))]',
  noteStrip: 'flex-[1_1_calc(18.5rem-var(--rows-out))]',
};

/** A row under the board: the page's gutter on a phone, the card's or the bar's on a desktop. */
const ROW = 'shrink-0 px-gutter lg:px-0';

/**
 * The board row: a 44px field with 8px over and under it, 60px, on a
 * phone; in the bar on a desktop, the bar's padding around it, the bar's
 * action before the steps. As high even with nothing in it (the variation
 * list): 60px on a phone (`--rows-out`), so the phone board does not
 * resize between the list and a variation, and 44px on a desktop, so the bar
 * keeps `--bar` and the card stays level with it (R-265).
 */
const BOARD_ROW = `${ROW} min-h-15 py-2 lg:flex lg:min-h-touch lg:items-center lg:gap-2 lg:py-0`;

/**
 * The board row's own content, taking the row's room beside its end, and
 * never less than its content: the steps do not shrink.
 */
const BOARD_ROW_MAIN = 'lg:flex-1';

/**
 * The bar's action at the board row's start on a desktop, before the
 * steps in the DOM too, so the steps always end at the bar's right edge;
 * nothing on a phone. It gives way to the steps, so its words wrap (Learn
 * variation's reason) and never push them sideways.
 */
const BAR_ACTION = 'hidden min-w-0 lg:block';

/**
 * The builder row's room in the desktop bar in Edit mode while the view
 * has no builder row (the variation list): `--builder-h`, so the bar and the
 * board keep their size. Nothing on a phone, whose budget follows the rows
 * shown.
 */
const BUILDER_ROOM = 'hidden lg:block lg:h-[var(--builder-h)]';

/**
 * The builder row, under the board row: 8px under it on a phone too, in
 * the bar on a desktop; no room when there is none.
 */
const BUILDER_ROW = `${ROW} pb-2 empty:hidden lg:pt-2 lg:pb-0`;

/** The status line, outside the scroller so a refusal is seen however far it has scrolled. */
const STATUS_ROW = `${ROW} lg:mb-3`;

/** The comment strip, pinned above the scroller; no room when there is none. */
const COMMENT_ROW = 'shrink-0 empty:hidden lg:mb-4';

/**
 * The scroller, the rest of the panel at every width. On a desktop the
 * move list in it takes the room left and scrolls on its own; the
 * scroller itself scrolls only when what is around the moves leaves them
 * less than their minimum (Task 18).
 */
const SCROLLER =
  'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-gutter pt-2 pb-3 lg:gap-4 lg:p-0 lg:-mx-1 lg:px-1';

export interface RepertoireFrameProps {
  /** The header: over the board on a phone, first on the card on a desktop. */
  readonly topBar: ReactNode;
  /** The board, as wide as its square. */
  readonly board: ReactNode;
  /**
   * The typed-move field and the step buttons, first under the board. Null
   * where the view has none (the variation list): the row keeps its height,
   * and the desktop bar draws no surface.
   */
  readonly boardRow: ReactNode;
  /**
   * The bar's action, at the board row's start on a desktop (R-253, R-275);
   * never shown on a phone. Null or absent: none.
   */
  readonly barAction?: ReactNode;
  /** The builder's row under the board row (Edit mode); null or absent: none. */
  readonly builderRow?: ReactNode;
  /**
   * Edit mode, whether or not the view shows the builder row: the desktop
   * bar keeps the row's room. Absent: whether there is a builder row.
   */
  readonly building?: boolean | undefined;
  /** The page's status line. */
  readonly status: ReactNode;
  /** The comment strip; null or absent: none. */
  readonly comment?: ReactNode;
  /** What scrolls under the rows: the panel's content. */
  readonly scroller: ReactNode;
  /** The page is still loading (aria-busy). */
  readonly busy?: boolean | undefined;
  /** The panel cell's basis on a phone; `standard` unless the view pins a note strip. */
  readonly panelBasis?: PanelBasis | undefined;
  /** What is outside the cells, after them: the page's live regions. */
  readonly children?: ReactNode;
}

/**
 * The board bar's cell (R-253): the board row with the bar's action at its
 * start, the builder row, and in Edit mode without a builder row its room;
 * on its surface only while there is a board row.
 */
function BarCell({
  boardRow,
  barAction,
  builderRow,
  building,
}: {
  readonly boardRow: ReactNode;
  readonly barAction: ReactNode;
  readonly builderRow: ReactNode;
  readonly building: boolean;
}): JSX.Element {
  const builderRoom = building && builderRow === null;
  const surface = boardRow === null ? '' : ` ${BAR_SURFACE}`;
  return (
    <div className={`${BAR_CELL}${surface}`}>
      <div data-board-row="" className={BOARD_ROW}>
        {barAction === null ? null : (
          <div className={BAR_ACTION}>{barAction}</div>
        )}
        <div className={BOARD_ROW_MAIN}>{boardRow}</div>
      </div>
      <div className={BUILDER_ROW}>{builderRow}</div>
      {builderRoom ? (
        <div aria-hidden="true" data-builder-room="" className={BUILDER_ROOM} />
      ) : null}
    </div>
  );
}

/**
 * The repertoire page's frame: places each cell's content, and owns the
 * phone's height budget and every row's spacing. The DOM order is the
 * visual order at every width, so Tab follows what the eye sees.
 */
export function RepertoireFrame({
  topBar,
  board,
  boardRow,
  barAction = null,
  builderRow = null,
  building = builderRow !== null,
  status,
  comment = null,
  scroller,
  busy = false,
  panelBasis = 'standard',
  children,
}: RepertoireFrameProps): JSX.Element {
  const hasRow = builderRow !== null;
  // Two flags, as the two widths budget differently: `data-builder` says a
  // builder row is shown, and the phone's panel gives up its room;
  // `data-building` says Edit mode, and the desktop bar keeps the row's
  // room whether the view shows it or not (BarCell's spacer), so the
  // desktop board keeps its size between the variation list and a variation.
  return (
    <main
      aria-busy={busy ? true : undefined}
      data-builder={hasRow ? '' : undefined}
      data-building={building ? '' : undefined}
      className={GRID}
    >
      <div aria-hidden="true" className={CARD} />
      <div className={TOP_BAR_CELL}>{topBar}</div>
      <div className={BOARD_CELL}>
        <div className={BOARD_SQUARE}>{board}</div>
      </div>
      <BarCell
        boardRow={boardRow}
        barAction={barAction}
        builderRow={builderRow}
        building={building}
      />
      <div
        className={`${PANEL_CELL} ${PANEL_BASIS[panelBasis]}`}
        data-panel-basis={panelBasis}
      >
        <div className={STATUS_ROW}>{status}</div>
        <div className={COMMENT_ROW}>{comment}</div>
        <div data-panel-scroller="" className={SCROLLER}>
          {scroller}
        </div>
      </div>
      {children}
    </main>
  );
}
