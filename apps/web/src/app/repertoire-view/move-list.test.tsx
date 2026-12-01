import { moveKey, type RepertoireMove } from '@mychess/chess';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  graphOf,
  LONDON,
  pathOf,
  TAIMANOV,
} from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import { MoveList, type MoveListProps } from './move-list';

const LONDON_GRAPH = graphOf(LONDON);

function renderList(over: Partial<MoveListProps> = {}) {
  const onGoto = vi.fn<(path: readonly RepertoireMove[]) => void>();
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <MoveList
        graph={LONDON_GRAPH}
        variationId="c1"
        path={[]}
        notedMoves={{}}
        onGoto={onGoto}
        {...over}
      />
    </NextIntlClientProvider>,
  );
  return onGoto;
}

const chip = (name: string) => screen.getByRole('button', { name });
/** The move numbers and SANs in reading order, separated by spaces. */
const text = (element: Element | null) =>
  Array.from(
    element?.querySelectorAll('span.tabular-nums, button') ?? [],
    (part) => part.textContent,
  ).join(' ');

const list = () =>
  screen.getByRole('region', { name: MESSAGES.repertoires.moves.title });

/**
 * The list as the eye reads it: a stretch of the main line as its numbers
 * and moves, a run of sidelines as its inline blocks, each in brackets.
 */
const rows = (): string[] =>
  Array.from(list().children, (row) =>
    row.hasAttribute('data-sidelines')
      ? Array.from(row.children, (block) => `(${text(block)})`).join(' ')
      : text(row),
  );

/** The list's row `index`. */
function rowAt(index: number): HTMLElement {
  const row = list().children.item(index);
  if (!(row instanceof HTMLElement)) throw new Error(`no row ${String(index)}`);
  return row;
}

/** The folded run's "+N" badge, named "N more lines" (R-262). */
const moreLines = (count: number) =>
  chip(`${String(count)} more ${count === 1 ? 'line' : 'lines'}`);

/** The open run's fold control. */
const foldControl = () => chip(MESSAGES.repertoires.moves.fold);

/** After 1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nc3: Black to move. */
const TAIMANOV_FEN =
  'r1bqkbnr/pp1p1ppp/2n1p3/8/3NP3/2N5/PPP2PPP/R1BQKB1R b KQkq - 2 5';

describe('MoveList', () => {
  it('writes the main line inline and the sideline as its own block (R-254)', () => {
    renderList();
    expect(rows()).toEqual([
      '1. d4 d5 2. Bf4 Nf6 3. e3 e6',
      '(3... c5 4. c3)',
      '4. Nf3',
    ]);
    // One wrapping line of text, not a grid of numbered rows.
    expect(rowAt(0).className).toContain('flex-wrap');
    expect(rowAt(0).className).not.toContain('grid');
    const sideline = chip('3... c5').closest('[data-sideline]');
    expect(text(sideline)).toBe('3... c5 4. c3');
    // A full-width block with a 2px guide line.
    expect(sideline?.className).toContain('w-full');
    expect(sideline?.className).toContain('border-l-2');
    expect(sideline?.className).toContain('pl-3');
    // First-level sidelines always show: nothing is folded.
    expect(screen.queryByRole('button', { expanded: false })).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'd4',
      'd5',
      'Bf4',
      'Nf6',
      'e3',
      'e6',
      'c5',
      'c3',
      'Nf3',
    ]);
  });

  it('writes sidelines smaller and muted, the main line in full (R-260)', () => {
    renderList();
    const main = chip('1. d4, has a comment').classList;
    expect(main).toContain('text-base');
    expect(main).toContain('text-fg');
    const sideline = chip('3... c5').closest('[data-sideline]');
    expect(sideline?.classList).toContain('text-sm');
    // The opponent's move muted, the player's semibold in a stronger tone.
    const theirs = chip('3... c5').classList;
    expect(theirs).toContain('text-sm');
    expect(theirs).toContain('text-fg-muted');
    expect(theirs).not.toContain('text-base');
    expect(theirs).not.toContain('font-semibold');
    const mine = chip('4. c3').classList;
    expect(mine).toContain('font-semibold');
    expect(mine).toContain('text-fg/80');
    expect(mine).not.toContain('text-base');
  });

  it('marks a move that transposes into a position the list already shows (#331)', () => {
    // 1... e6 2. c4 d5 reaches the position after 1... d5 2. c4 e6.
    renderList({
      graph: graphOf('1. d4 d5 (1... e6 2. c4 d5) 2. c4 e6 3. Nc3 *'),
    });
    const moves = MESSAGES.repertoires.moves;
    const transposing = chip(`2... d5, ${moves.transposes}`);
    expect(transposing.querySelector('[data-transposition]')).not.toBeNull();
    // A hover title says what the marker means (ux sign-off).
    expect(transposing.title).toBe(moves.transposesHint);
    expect(chip('3. Nc3').hasAttribute('title')).toBe(false);
    // A leaf that ends the line is not a transposition.
    expect(chip('3. Nc3').querySelector('[data-transposition]')).toBeNull();
    expect(
      screen.getAllByRole('button', { name: new RegExp(moves.transposes) }),
    ).toHaveLength(1);
  });

  it('writes a move’s marks in the order its name says them (#422)', () => {
    const graph = graphOf(
      '1. d4 d5 (1... e6 2. c4 d5 {Same as the main line}) 2. c4 e6 3. Nc3 *',
    );
    const d5 = graph.moves.find((m) => m.san === 'd5' && m.comment !== null);
    const key = moveKey(d5?.from ?? '', 'd5');
    renderList({
      graph,
      notedMoves: { [key]: 'Mine' },
      keptNoteMoves: new Set([key]),
    });
    const moves = MESSAGES.repertoires.moves;
    const word = (glyph: Element): string => {
      const note = glyph.getAttribute('data-note');
      if (note === 'personal') return moves.hasNote;
      if (note === 'kept') return moves.hasKeptCoachNote;
      if (glyph.hasAttribute('data-transposition')) return moves.transposes;
      return moves.hasComment;
    };
    const name = [
      '2... d5',
      moves.hasComment,
      moves.hasNote,
      moves.hasKeptCoachNote,
      moves.transposes,
    ].join(', ');
    const glyphs = Array.from(chip(name).querySelectorAll('svg'), word);
    expect(['2... d5', ...glyphs].join(', ')).toBe(name);
  });

  it('shows each move NAG glyphs after its SAN (R-175)', () => {
    renderList({
      graph: graphOf('1. d4 $1 d5 2. c4 $14 e6 $146 *'),
    });
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'd4!',
      'd5',
      'c4 ⩲',
      'e6',
    ]);
    expect(chip('1. d4!')).toBeTruthy();
    expect(chip('2. c4 ⩲')).toBeTruthy();
  });

  it('writes the position assessment muted after the move, the name unchanged (R-267)', () => {
    const graph = graphOf('1. d4 $1 $14 d5 2. c4 *');
    renderList({ graph });
    const d4 = chip('1. d4! ⩲');
    const position = d4.querySelector('[data-position-glyph]');
    expect(position?.textContent.trim()).toBe('⩲');
    expect(position?.classList).toContain('text-fg-muted');
    // The move assessment stays with the SAN.
    expect(position?.previousSibling?.textContent).toBe('d4!');
    expect(chip('1... d5').querySelector('[data-position-glyph]')).toBeNull();
    cleanup();
    // On the current move's accent, it keeps the accent's text colour.
    renderList({ graph, path: pathOf(graph, ['d4']) });
    expect(
      chip('1. d4! ⩲').querySelector('[data-position-glyph]')?.classList,
    ).not.toContain('text-fg-muted');
  });

  it('goes to a move with the moves from the root', () => {
    const onGoto = renderList();
    fireEvent.click(chip('3... c5'));
    expect(onGoto.mock.lastCall?.[0].map((m) => m.san)).toEqual([
      'd4',
      'd5',
      'Bf4',
      'Nf6',
      'e3',
      'c5',
    ]);
  });

  it('marks the current move', () => {
    const d4 = LONDON_GRAPH.moves.find((m) => m.san === 'd4');
    renderList({ path: d4 === undefined ? [] : [d4] });
    expect(chip('1. d4, has a comment').getAttribute('aria-current')).toBe(
      'true',
    );
    expect(chip('1... d5').getAttribute('aria-current')).toBeNull();
  });

  it('names a move with a comment or a note, and weighs the side’s own moves', () => {
    const d5 = LONDON_GRAPH.moves.find((m) => m.san === 'd5');
    renderList({ notedMoves: { [moveKey(d5?.from ?? '', 'd5')]: 'Mine' } });
    expect(chip('1. d4, has a comment').className).toContain('font-semibold');
    expect(chip('1... d5, has my note').className).not.toContain(
      'font-semibold',
    );
  });

  it('marks a Personal note with a lock, and a coach’s own note with a pen', () => {
    const d5 = LONDON_GRAPH.moves.find((m) => m.san === 'd5');
    const notes = { [moveKey(d5?.from ?? '', 'd5')]: 'Mine' };
    renderList({ notedMoves: notes });
    expect(
      chip('1... d5, has my note').querySelector('[data-note="personal"]'),
    ).not.toBeNull();
    cleanup();
    renderList({ notedMoves: notes, noteKind: 'coach' });
    const coach = chip(`1... d5, ${MESSAGES.repertoires.moves.hasCoachNote}`);
    expect(coach.querySelector('[data-note="coach"]')).not.toBeNull();
    expect(coach.querySelector('[data-note="personal"]')).toBeNull();
  });

  it('marks a coach note a fork kept with a pen, next to the owner’s lock (R-47)', () => {
    const d5 = LONDON_GRAPH.moves.find((m) => m.san === 'd5');
    const d4 = LONDON_GRAPH.moves.find((m) => m.san === 'd4');
    const d5Key = moveKey(d5?.from ?? '', 'd5');
    renderList({
      notedMoves: { [d5Key]: 'Mine' },
      keptNoteMoves: new Set([d5Key, moveKey(d4?.from ?? '', 'd4')]),
    });
    const both = chip(
      `1... d5, has my note, ${MESSAGES.repertoires.moves.hasKeptCoachNote}`,
    );
    expect(
      Array.from(both.querySelectorAll('[data-note]'), (mark) =>
        mark.getAttribute('data-note'),
      ),
    ).toEqual(['personal', 'kept']);
    const kept = chip(
      `1. d4, has a comment, ${MESSAGES.repertoires.moves.hasKeptCoachNote}`,
    );
    expect(
      kept.querySelector('[data-note="kept"] path')?.getAttribute('d'),
    ).toBe(both.querySelector('[data-note="kept"] path')?.getAttribute('d'));
    expect(kept.querySelector('[data-note="personal"]')).toBeNull();
  });

  it('goes on with Black’s numbered move in a new line after sidelines on White’s move', () => {
    renderList({ graph: graphOf(TAIMANOV, 'black'), variationId: 'c1' });
    expect(rows()).toEqual([
      '1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nc3 Qc7 6. Be3',
      '(6. Be2 a6 7. O-O +1 7... Nf6) (6. g3 a6)',
      '6... a6 7. Qd2 Nf6',
    ]);
    expect(
      within(rowAt(2)).getByRole('button', { name: '6... a6, has a comment' }),
    ).toBeDefined();
  });

  it('starts a variation whose root has Black to move with Black’s numbered move', () => {
    renderList({
      graph: graphOf(
        `[FEN "${TAIMANOV_FEN}"]\n[SetUp "1"]\n\n5... Qc7 6. Be3 a6 *`,
        'black',
      ),
      variationId: 'c1',
    });
    expect(rows()).toEqual(['1... Qc7 2. Be3 a6']);
  });

  describe('folding the sidelines inside a sideline (R-255)', () => {
    const TAIMANOV_GRAPH = graphOf(TAIMANOV, 'black');
    const TO_SEVEN_BE3 = [
      ...['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7'],
      ...['Be2', 'a6', 'Be3'],
    ];

    it('folds a nested run into one “+N lines” chip, counting its lines', () => {
      renderList({
        graph: graphOf(
          '1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 (3... e6)) (2... e6) 3. d4) 2. Nf3 *',
        ),
      });
      expect(rows()).toEqual([
        '1. e4 e5',
        '(1... c5 2. Nf3 d6 +3 3. d4)',
        '2. Nf3',
      ]);
      expect(moreLines(3).getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('button', { name: /^2\.\.\. Nc6/ })).toBeNull();
    });

    it('shows the folded run as a small “+N” badge right after its move (R-262)', () => {
      renderList({ graph: TAIMANOV_GRAPH });
      const badge = moreLines(1);
      expect(badge.textContent).toBe('+1');
      // Right after 7. O-O, with no gap before it.
      expect(badge.previousElementSibling).toBe(chip('7. O-O'));
      expect(badge.classList).toContain('-ml-1');
      // It wraps with its move, never alone at the start of the next row.
      const wrapper = badge.parentElement;
      expect(wrapper?.classList).toContain('whitespace-nowrap');
      expect(wrapper?.contains(chip('7. O-O'))).toBe(true);
      const pill = badge.firstElementChild;
      expect(pill?.classList).toContain('text-xs');
      expect(pill?.classList).toContain('rounded-pill');
      expect(pill?.classList).toContain('bg-sunken');
      // Still a touch target on a phone.
      expect(badge.classList).toContain('min-h-touch');
      fireEvent.click(badge);
      expect(foldControl().textContent).toBe(MESSAGES.repertoires.moves.fold);
    });

    it('opens the run on a click, and folds it again with its fold control', () => {
      renderList({ graph: TAIMANOV_GRAPH });
      fireEvent.click(moreLines(1));
      const nested = chip('7. Be3').closest('[data-sideline]');
      // The nested sideline is a block inside its parent's, inline.
      expect(nested?.parentElement?.closest('[data-sideline]')).toBe(
        chip('6. Be2').closest('[data-sideline]'),
      );
      expect(text(nested)).toBe('7. Be3 Nf6');
      expect(foldControl().getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(foldControl());
      expect(screen.queryByRole('button', { name: '7. Be3' })).toBeNull();
      expect(moreLines(1)).toBeDefined();
    });

    it('opens by itself while the current move is inside it', () => {
      renderList({
        graph: TAIMANOV_GRAPH,
        path: pathOf(TAIMANOV_GRAPH, TO_SEVEN_BE3),
      });
      expect(chip('7. Be3').getAttribute('aria-current')).toBe('true');
      expect(screen.queryByRole('button', { expanded: false })).toBeNull();
      // Folding it would hide the current move, so it offers no fold.
      expect(
        screen.queryByRole('button', { name: MESSAGES.repertoires.moves.fold }),
      ).toBeNull();
    });

    it('stays folded while the current move is on the line it branches from', () => {
      renderList({
        graph: TAIMANOV_GRAPH,
        path: pathOf(TAIMANOV_GRAPH, [...TO_SEVEN_BE3.slice(0, -1), 'O-O']),
      });
      expect(chip('7. O-O').getAttribute('aria-current')).toBe('true');
      expect(moreLines(1)).toBeDefined();
    });

    it('folds every run again when the variation changes', () => {
      const view = (variationId: string) => (
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <MoveList
            graph={TAIMANOV_GRAPH}
            variationId={variationId}
            path={[]}
            notedMoves={{}}
            onGoto={vi.fn()}
          />
        </NextIntlClientProvider>
      );
      const { rerender } = render(view('c1'));
      fireEvent.click(moreLines(1));
      expect(chip('7. Be3')).toBeDefined();
      rerender(view('c2'));
      rerender(view('c1'));
      expect(moreLines(1).getAttribute('aria-expanded')).toBe('false');
    });
  });

  describe('shortening a long first-level sideline (R-261)', () => {
    /** 1... c5 runs 11 half-moves on its own line, a run after the 5th and the 9th. */
    const LONG_GRAPH = graphOf(
      '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 (3... Nf6 4. Nc3) 4. Nxd4 Nf6 5. Nc3 a6 (5... Nc6) 6. Be3 e5) 2. Nf3 *',
    );
    const TO_NXD4 = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'];
    const more = (count: number) => chip(`... ${String(count)} more`);
    const c5Block = () => chip('1... c5').closest('[data-sideline]');

    it('shows its first 6 half-moves with the runs among them, then “... N more”', () => {
      renderList({ graph: LONG_GRAPH });
      expect(rows()).toEqual([
        '1. e4 e5',
        '(1... c5 2. Nf3 d6 3. d4 cxd4 +1 4. Nxd4 ... 5 more)',
        '2. Nf3',
      ]);
      expect(more(5).getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('button', { name: '6. Be3' })).toBeNull();
      expect(screen.queryByRole('button', { name: '5... Nc6' })).toBeNull();
    });

    it('opens on a click, and folds again with its fold control', () => {
      renderList({ graph: LONG_GRAPH });
      fireEvent.click(more(5));
      expect(text(c5Block())).toBe(
        '1... c5 2. Nf3 d6 3. d4 cxd4 +1 4. Nxd4 Fold 4... Nf6 5. Nc3 a6 +1 6. Be3 e5',
      );
      expect(foldControl().getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(foldControl());
      expect(screen.queryByRole('button', { name: '6. Be3' })).toBeNull();
      expect(more(5)).toBeDefined();
    });

    it('opens by itself while the current move is in its hidden part, a nested run’s too', () => {
      renderList({
        graph: LONG_GRAPH,
        path: pathOf(LONG_GRAPH, [...TO_NXD4, 'Nf6', 'Nc3', 'Nc6']),
      });
      expect(chip('5... Nc6').getAttribute('aria-current')).toBe('true');
      // No break before the rest, so Black's move goes on unnumbered.
      expect(text(c5Block())).toBe(
        '1... c5 2. Nf3 d6 3. d4 cxd4 +1 4. Nxd4 Nf6 5. Nc3 a6 5... Nc6 6. Be3 e5',
      );
      expect(screen.queryByRole('button', { name: /more$/ })).toBeNull();
      expect(
        screen.queryByRole('button', { name: MESSAGES.repertoires.moves.fold }),
      ).toBeNull();
    });

    it('stays shortened while the current move is in its shown part', () => {
      renderList({ graph: LONG_GRAPH, path: pathOf(LONG_GRAPH, TO_NXD4) });
      expect(chip('4. Nxd4').getAttribute('aria-current')).toBe('true');
      expect(more(5)).toBeDefined();
    });

    it('is shortened again when the variation changes', () => {
      const view = (variationId: string) => (
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <MoveList
            graph={LONG_GRAPH}
            variationId={variationId}
            path={[]}
            notedMoves={{}}
            onGoto={vi.fn()}
          />
        </NextIntlClientProvider>
      );
      const { rerender } = render(view('c1'));
      fireEvent.click(more(5));
      rerender(view('c2'));
      rerender(view('c1'));
      expect(more(5).getAttribute('aria-expanded')).toBe('false');
    });

    it('leaves a sideline of 6 half-moves whole', () => {
      renderList({
        graph: graphOf(
          '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4) 2. Nf3 *',
        ),
      });
      expect(screen.queryByRole('button', { name: /more$/ })).toBeNull();
      expect(chip('4. Nxd4')).toBeDefined();
    });
  });

  it('has touch-sized chips on a phone and compact ones on a desktop', () => {
    renderList();
    const { className } = chip('1... d5');
    expect(className).toContain('min-h-touch');
    expect(className).toContain('min-w-touch');
    expect(className).toContain('lg:min-h-7');
    expect(className).toContain('lg:min-w-0');
  });

  describe('bringing the current move into view (finding 8)', () => {
    /** A rect from `top` to `bottom`, the rest zero. */
    const rect = (top: number, bottom: number): DOMRect => ({
      top,
      bottom,
      left: 0,
      right: 0,
      width: 0,
      height: bottom - top,
      x: 0,
      y: top,
      toJSON: () => ({}),
    });

    /**
     * Renders the list in a 100px scroller scrolled to `scrollTop`, with
     * the current move's chip at `chipTop` (44px high) as the scroller sees
     * it. Between the list and the scroller sits a box that clips sideways
     * (overflow-x hidden makes its overflow-y compute to auto) but has
     * nothing to scroll; outside the scroller, an ancestor that clips and
     * scrolls too. The page never scrolls.
     */
    function renderScrolled(scrollTop: number, chipTop: number) {
      setScrollTop(scrollTop);
      stubHeight('scrollHeight');
      stubHeight('clientHeight');
      const pageScroll = vi.spyOn(window, 'scrollTo').mockReturnValue();
      const intoView = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: intoView,
      });
      vi.spyOn(
        HTMLElement.prototype,
        'getBoundingClientRect',
      ).mockImplementation(function (this: HTMLElement) {
        if (this.dataset['testid'] === 'scroller') return rect(0, 100);
        if (this.getAttribute('aria-current') === 'true')
          return rect(chipTop, chipTop + 44);
        return rect(0, 0);
      });
      const d5 = LONDON_GRAPH.moves.find((m) => m.san === 'd5');
      const d4 = LONDON_GRAPH.moves.find((m) => m.san === 'd4');
      render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <div
            data-testid="outer"
            data-scroll-height="2000"
            data-client-height="800"
            style={{ overflowX: 'hidden', overflowY: 'auto' }}
          >
            <div
              data-testid="scroller"
              data-scroll-height="400"
              data-client-height="100"
              style={{ overflowY: 'auto' }}
            >
              <div
                data-testid="clipper"
                style={{ overflowX: 'hidden', overflowY: 'auto' }}
              >
                <MoveList
                  graph={LONDON_GRAPH}
                  variationId="c1"
                  path={d4 === undefined || d5 === undefined ? [] : [d4, d5]}
                  notedMoves={{}}
                  onGoto={vi.fn()}
                />
              </div>
            </div>
          </div>
        </NextIntlClientProvider>,
      );
      return {
        scroller: screen.getByTestId('scroller'),
        clipper: screen.getByTestId('clipper'),
        outer: screen.getByTestId('outer'),
        pageScroll,
        intoView,
      };
    }

    /** `scrollHeight` or `clientHeight` from the element's data, else 0. */
    function stubHeight(name: 'scrollHeight' | 'clientHeight'): void {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return Number(this.dataset[name] ?? 0);
        },
      });
    }

    function setScrollTop(scrollTop: number): void {
      Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
        configurable: true,
        get(this: HTMLElement) {
          return Number(this.dataset['scrollTop'] ?? scrollTop);
        },
        set(this: HTMLElement, value: number) {
          this.dataset['scrollTop'] = String(value);
        },
      });
    }

    afterEach(() => {
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollTop');
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
      Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
    });

    it('scrolls its scroller down to a move below it, and never the page', () => {
      const { scroller, pageScroll, intoView } = renderScrolled(0, 150);
      expect(scroller.scrollTop).toBe(94);
      expect(pageScroll).not.toHaveBeenCalled();
      expect(intoView).not.toHaveBeenCalled();
    });

    it('passes over a box that clips but has nothing to scroll, and leaves the ancestors outside alone', () => {
      const { scroller, clipper, outer } = renderScrolled(0, 150);
      expect(scroller.scrollTop).toBe(94);
      expect(clipper.scrollTop).toBe(0);
      expect(outer.scrollTop).toBe(0);
    });

    it('scrolls its scroller up to a move above it', () => {
      const { scroller } = renderScrolled(200, -50);
      expect(scroller.scrollTop).toBe(150);
    });

    it('leaves a move already in view where it is', () => {
      const { scroller } = renderScrolled(30, 20);
      expect(scroller.scrollTop).toBe(30);
    });
  });

  it('says when the variation has no moves', () => {
    renderList({ variationId: 'c9' });
    expect(screen.getByText(MESSAGES.repertoires.panel.noMoves)).toBeDefined();
  });

  it('asks for the first move of an empty variation in builder mode', () => {
    renderList({ variationId: 'c9', building: true });
    expect(
      screen.getByText(MESSAGES.repertoires.builder.playFirst),
    ).toBeDefined();
  });
});
