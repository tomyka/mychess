import {
  namedPositions,
  START_KEY,
  type NamedPositions,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, pathOf, TAIMANOV } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import { BarPosition } from './bar-position';

const TAIMANOV_GRAPH = graphOf(TAIMANOV, 'black');

/** A king and pawn ending: no opening names any of its positions. */
const ENDING = graphOf(
  '[SetUp "1"]\n[FEN "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"]\n\n1. Kd2 Kd5 *',
);

function chapterIdOf(graph: RepertoireGraph): string {
  const [chapter] = graph.chapters;
  if (chapter === undefined) throw new Error('no chapter');
  return chapter.id;
}

/**
 * The bar at `path`, with the named positions the server sends the page
 * (`chapterNamesOf`); `openings` stands in for a map without them.
 */
function renderBar(
  graph: RepertoireGraph,
  path: readonly RepertoireMove[],
  openings: NamedPositions = namedPositions(graph),
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <div data-testid="bar">
        <BarPosition
          graph={graph}
          chapterId={chapterIdOf(graph)}
          path={path}
          openings={openings}
        />
      </div>
    </NextIntlClientProvider>,
  );
}

const classesOf = (element: Element | null | undefined): readonly string[] =>
  (element?.getAttribute('class') ?? '').split(/\s+/u);

describe('BarPosition (R-263)', () => {
  it('shows the current move with its number, then the opening of the position as "ECO · name"', () => {
    const path = pathOf(TAIMANOV_GRAPH, [
      'e4',
      'c5',
      'Nf3',
      'e6',
      'd4',
      'cxd4',
      'Nxd4',
      'Nc6',
      'Nc3',
      'Qc7',
      'Be3',
      'a6',
    ]);
    renderBar(TAIMANOV_GRAPH, path);
    const move = screen.getByText('6... a6');
    const opening = screen.getByText(
      'B48 · Sicilian Defense: Taimanov Variation, Bastrikov Variation, English Attack',
    );
    expect(move.nextElementSibling).toBe(opening);
  });

  it('names a transposition by the position, whatever the move order', () => {
    const graph = graphOf('1. Nf3 d5 2. d4 *');
    renderBar(graph, pathOf(graph, ['Nf3', 'd5', 'd4']));
    expect(screen.getByText('2. d4')).toBeDefined();
    expect(screen.getByText(/^D02 · /u)).toBeDefined();
  });

  it('truncates both lines with an ellipsis, so they never grow the bar, and shows on a desktop only', () => {
    const graph = graphOf('1. e4 e5 2. Nf3 *');
    renderBar(graph, pathOf(graph, ['e4', 'e5', 'Nf3']));
    const move = screen.getByText('2. Nf3');
    const opening = screen.getByText(/^C40 · /u);
    expect(classesOf(move)).toContain('truncate');
    expect(classesOf(opening)).toContain('truncate');
    expect(classesOf(opening)).toContain('text-fg-muted');
    // A mouse user reads a cut line in full on hover.
    expect(move.getAttribute('title')).toBe('2. Nf3');
    expect(opening.getAttribute('title')).toBe(opening.textContent);
    const box = move.parentElement;
    expect(classesOf(box)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block', 'min-w-0', 'flex-1']),
    );
  });

  it('writes the move’s position assessment muted, as the move list does (R-267)', () => {
    const graph = graphOf('1. e4 e5 $1 $14 2. Nf3 *');
    renderBar(graph, pathOf(graph, ['e4', 'e5']));
    const move = screen.getByTitle('1... e5! ⩲');
    expect(move.textContent).toBe('1... e5! ⩲');
    const position = move.querySelector('[data-position-glyph]');
    expect(position?.textContent).toBe(' ⩲');
    expect(classesOf(position)).toContain('text-fg-muted');
  });

  it('shows the move alone where no opening names the position', () => {
    const root = ENDING.chapters[0]?.rootKey ?? START_KEY;
    const path = pathOf(ENDING, ['Kd2', 'Kd5'], root);
    renderBar(ENDING, path);
    const move = screen.getByText('1... Kd5');
    expect(move.nextElementSibling).toBeNull();
    expect(screen.queryByText(/ · /u)).toBeNull();
  });

  it('names the position only from the named positions the server sent, never the ECO table (S3 decision 17)', () => {
    const graph = graphOf('1. e4 e5 2. Nf3 *');
    const path = pathOf(graph, ['e4', 'e5', 'Nf3']);
    // A position a builder edit just added: not in the map until it is sent again.
    renderBar(graph, path, {});
    expect(screen.getByText('2. Nf3').nextElementSibling).toBeNull();
    cleanup();
    renderBar(graph, path, {
      [path[0]?.to ?? '']: { code: 'X01', name: 'Sent by the server' },
    });
    expect(screen.getByText('X01 · Sent by the server')).toBeDefined();
  });

  it('shows nothing at the chapter root', () => {
    const graph = graphOf('1. e4 e5 *');
    renderBar(graph, []);
    expect(screen.getByTestId('bar').childElementCount).toBe(0);
  });
});
