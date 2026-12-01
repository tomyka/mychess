import {
  moveKey,
  START_KEY,
  type MoveChanges,
  type RepertoireGraph,
} from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import {
  graphOf,
  LONDON,
  TAIMANOV,
} from '../../../../../test/fixtures/repertoires';
import { MESSAGES } from '../../../../i18n/catalogue';
import { ChangesSummary } from './changes-summary';

const changesText = MESSAGES.assignment.changes;
const LONDON_GRAPH = graphOf(LONDON);
const TAIMANOV_GRAPH = graphOf(TAIMANOV, 'black');

/** The position after `sans` from the start, along the graph's moves. */
function keyAfter(graph: RepertoireGraph, ...sans: string[]): string {
  return sans.reduce((key, san) => {
    const move = graph.moves.find((m) => m.from === key && m.san === san);
    if (move === undefined) throw new Error(`no ${san}`);
    return move.to;
  }, START_KEY);
}

/** The id of the graph's variation at `index`. */
function variationId(graph: RepertoireGraph, index: number): string {
  const variation = graph.variations[index];
  if (variation === undefined) throw new Error(`no variation ${String(index)}`);
  return variation.id;
}

/** The London's variations are named after their openings, by variation id. */
const TAXONOMY_NAMES = {
  [variationId(LONDON_GRAPH, 0)]: 'London System',
  [variationId(LONDON_GRAPH, 1)]: "Queen's Pawn Game",
};

const NONE: MoveChanges = { added: [], removed: [], commentsChanged: 0 };

function renderSummary(
  changes: MoveChanges,
  graph: RepertoireGraph = LONDON_GRAPH,
) {
  return render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ChangesSummary
        graph={graph}
        changes={changes}
        names={{
          taxonomyNames: TAXONOMY_NAMES,
          distinctions: {},
        }}
      />
    </NextIntlClientProvider>,
  );
}

const summary = () =>
  screen.getByRole('region', { name: MESSAGES.assignment.changes.title });

describe('ChangesSummary (R-133)', () => {
  it('shows nothing when nothing changed', () => {
    const { container } = renderSummary(NONE);
    expect(container.innerHTML).toBe('');
  });

  it('lists the moves added and removed under their variation, with move numbers', () => {
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    renderSummary({
      added: [
        {
          moveKey: moveKey(afterD5, 'Bf4'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
      ],
      removed: [
        {
          moveKey: moveKey(afterD5, 'c4'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
      ],
      commentsChanged: 0,
    });
    const region = summary();
    expect(
      within(region).getByRole('heading', {
        level: 2,
        name: changesText.title,
      }),
    ).toBeDefined();
    const variation = within(region).getByRole('heading', { level: 3 });
    expect(variation.textContent).toBe('Variation 1 — London System');
    expect(within(region).getByText('Added: 2. Bf4')).toBeDefined();
    // A removed move is no longer in the graph: no move number for it.
    expect(within(region).getByText('Removed: c4')).toBeDefined();
  });

  it('writes an added move with its signs (R-268)', () => {
    const graph = graphOf('1. d4 d5 2. Bf4 $1 $14 *');
    renderSummary(
      {
        added: [
          {
            moveKey: moveKey(keyAfter(graph, 'd4', 'd5'), 'Bf4'),
            variationId: variationId(graph, 0),
          },
        ],
        removed: [],
        commentsChanged: 0,
      },
      graph,
    );
    expect(within(summary()).getByText('Added: 2. Bf4! ⩲')).toBeDefined();
  });

  it('lists the variations in the repertoire’s order, each with only its own moves', () => {
    const afterNf6 = keyAfter(LONDON_GRAPH, 'd4', 'Nf6');
    const afterE6 = keyAfter(
      LONDON_GRAPH,
      'd4',
      'd5',
      'Bf4',
      'Nf6',
      'e3',
      'e6',
    );
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    renderSummary({
      added: [
        {
          moveKey: moveKey(afterNf6, 'Bf4'),
          variationId: variationId(LONDON_GRAPH, 1),
        },
        {
          moveKey: moveKey(afterE6, 'Nf3'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
        {
          moveKey: moveKey(afterD5, 'Bf4'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
      ],
      removed: [],
      commentsChanged: 0,
    });
    const headings = within(summary())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual([
      'Variation 1 — London System',
      "Variation 2 — Queen's Pawn Game",
    ]);
    // Within a variation, in the order they are played.
    expect(screen.getByText('Added: 2. Bf4 and 4. Nf3')).toBeDefined();
    expect(screen.getByText('Added: 2. Bf4')).toBeDefined();
    expect(screen.queryByText(/Removed/)).toBeNull();
  });

  it('puts the moves the variation does not have after those it has, as they came', () => {
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    const afterE6 = keyAfter(
      LONDON_GRAPH,
      'd4',
      'd5',
      'Bf4',
      'Nf6',
      'e3',
      'e6',
    );
    const elsewhere = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -';
    const variation = variationId(LONDON_GRAPH, 0);
    renderSummary({
      added: [],
      removed: [
        { moveKey: moveKey(elsewhere, 'Nf6'), variationId: variation },
        { moveKey: moveKey(afterE6, 'Nf3'), variationId: variation },
        { moveKey: moveKey(elsewhere, 'd5'), variationId: variation },
        { moveKey: moveKey(afterD5, 'Bf4'), variationId: variation },
      ],
      commentsChanged: 0,
    });
    expect(
      screen.getByText('Removed: 2. Bf4, 4. Nf3, Nf6, and d5'),
    ).toBeDefined();
  });

  it('tells two variations named after the same opening apart by number and distinction', () => {
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    const afterNf6 = keyAfter(LONDON_GRAPH, 'd4', 'Nf6');
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <ChangesSummary
          graph={LONDON_GRAPH}
          changes={{
            added: [
              {
                moveKey: moveKey(afterD5, 'Bf4'),
                variationId: variationId(LONDON_GRAPH, 0),
              },
              {
                moveKey: moveKey(afterNf6, 'Bf4'),
                variationId: variationId(LONDON_GRAPH, 1),
              },
            ],
            removed: [],
            commentsChanged: 0,
          }}
          names={{
            taxonomyNames: {
              [variationId(LONDON_GRAPH, 0)]: 'London System',
              [variationId(LONDON_GRAPH, 1)]: 'London System',
            },
            distinctions: {
              [variationId(LONDON_GRAPH, 0)]: {
                eco: 'D00',
                firstMove: { number: '1...', move: 'd5', position: '' },
              },
              [variationId(LONDON_GRAPH, 1)]: {
                eco: 'A45',
                firstMove: { number: '1...', move: 'Nf6', position: '' },
              },
            },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual([
      'Variation 1 — London System (D00, 1...\u00A0d5)',
      'Variation 2 — London System (A45, 1...\u00A0Nf6)',
    ]);
  });

  it('does not repeat the number of a variation named by its number', () => {
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    const graph: RepertoireGraph = {
      ...LONDON_GRAPH,
      variations: LONDON_GRAPH.variations.map((variation, index) => ({
        ...variation,
        nameSource: { kind: 'index', number: index + 1 },
      })),
    };
    renderSummary(
      {
        ...NONE,
        added: [
          {
            moveKey: moveKey(afterD5, 'Bf4'),
            variationId: variationId(graph, 0),
          },
        ],
      },
      graph,
    );
    expect(
      within(summary()).getByRole('heading', { level: 3 }).textContent,
    ).toBe('Variation 1');
  });

  it('numbers Black’s moves with an ellipsis', () => {
    const afterE4 = keyAfter(TAIMANOV_GRAPH, 'e4');
    renderSummary(
      {
        added: [
          {
            moveKey: moveKey(afterE4, 'c5'),
            variationId: variationId(TAIMANOV_GRAPH, 0),
          },
        ],
        removed: [],
        commentsChanged: 0,
      },
      TAIMANOV_GRAPH,
    );
    expect(screen.getByText('Added: 1... c5')).toBeDefined();
  });

  it('names a move the variation does not have by its move alone', () => {
    const gone = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -';
    renderSummary({
      added: [],
      removed: [
        {
          moveKey: moveKey(gone, 'Nf6'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
      ],
      commentsChanged: 0,
    });
    expect(screen.getByText('Removed: Nf6')).toBeDefined();
  });

  it('puts the moves of a variation deleted since under "deleted variations", last', () => {
    const afterD5 = keyAfter(LONDON_GRAPH, 'd4', 'd5');
    renderSummary({
      added: [
        {
          moveKey: moveKey(afterD5, 'Bf4'),
          variationId: variationId(LONDON_GRAPH, 0),
        },
      ],
      removed: [
        { moveKey: moveKey(START_KEY, 'e4'), variationId: 'gone-1' },
        { moveKey: moveKey(START_KEY, 'c4'), variationId: 'gone-2' },
      ],
      commentsChanged: 0,
    });
    const headings = within(summary())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual([
      'Variation 1 — London System',
      changesText.deletedVariations,
    ]);
    expect(screen.getByText('Removed: e4 and c4')).toBeDefined();
  });

  it('counts the moves whose comments or marks changed, singular and plural', () => {
    for (const [count, text] of [
      [1, 'Comments or marks changed on 1 move'],
      [2, 'Comments or marks changed on 2 moves'],
    ] as const) {
      const { unmount } = renderSummary({ ...NONE, commentsChanged: count });
      expect(within(summary()).getByText(text)).toBeDefined();
      expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
      unmount();
    }
  });
});
