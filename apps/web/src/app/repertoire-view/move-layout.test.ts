import { chapterTree, START_NUMBERING, type Side } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, pathOf, TAIMANOV } from '../../../test/fixtures/repertoires';
import {
  moveListLayout,
  type InlineItem,
  type MainLineItem,
  type MoveItem,
} from './move-layout';
import { lineTokens } from './move-rows';

// The chapters below all start from the initial position: White moves first.

/** A move as the list writes it: its number where the line needs one, then its badge. */
function moveText({ token, badge }: MoveItem): string {
  const number =
    token.numbered || START_NUMBERING.isWhite(token.ply)
      ? `${START_NUMBERING.number(token.ply)} `
      : '';
  const after = badge === null ? '' : ` [+${String(badge.lines)}]`;
  return `${number}${token.move.san}${after}`;
}

/** An item of a variation block as text: a block in "(...)", a control in "[...]". */
function inlineText(item: InlineItem): string {
  switch (item.kind) {
    case 'move':
      return moveText(item);
    case 'more':
      return `[... ${String(item.hiddenMoves)} more]`;
    case 'fold':
      return '[fold]';
    case 'block':
      return `(${item.items.map(inlineText).join(' ')})`;
  }
}

/** The list as text: each main-line stretch, and each run as its blocks. */
const layoutText = (items: readonly MainLineItem[]): string[] =>
  items.map((item) =>
    item.kind === 'stretch'
      ? item.moves.map(moveText).join(' ')
      : item.blocks.map(inlineText).join(' '),
  );

/** The open keys of the controls in `items`, by their text, in reading order. */
function controlsOf(items: readonly InlineItem[]): [string, string][] {
  return items.flatMap((item): [string, string][] => {
    if (item.kind === 'block') return controlsOf(item.items);
    if (item.kind !== 'move') return [[inlineText(item), item.openKey]];
    return item.badge === null
      ? []
      : [[`[+${String(item.badge.lines)}]`, item.badge.openKey]];
  });
}

/**
 * The list of `pgn` with the current move at the end of `current`, after
 * the viewer clicked `clicks` (each the first control written so) in
 * turn, as the list keeps its open keys.
 */
function listAfter({
  pgn,
  side = 'white',
  current = [],
  clicks = [],
}: Row): string[] {
  const graph = graphOf(pgn, side);
  const tokens = lineTokens(chapterTree(graph, 'c1'), 0, []);
  const path = pathOf(graph, current);
  const open = new Set<string>();
  for (const click of clicks) {
    const runs = moveListLayout(tokens, path, open).flatMap((item) =>
      item.kind === 'run' ? controlsOf(item.blocks) : [],
    );
    const key = runs.find(([text]) => text === click)?.[1];
    if (key === undefined) throw new Error(`no control ${click}`);
    if (!open.delete(key)) open.add(key);
  }
  return layoutText(moveListLayout(tokens, path, open));
}

/** A White repertoire with a three-line run nested inside the 1... c5 variation. */
const NESTED =
  '1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 (3... e6)) (2... e6) 3. d4) 2. Nf3 *';

/**
 * A White repertoire whose 1... c5 variation runs 11 half-moves on its own
 * line, with a run after its 5th move and one after its 9th.
 */
const LONG =
  '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 (3... Nf6 4. Nc3) 4. Nxd4 Nf6 5. Nc3 a6 (5... Nc6) 6. Be3 e5) 2. Nf3 *';
const C5_LINE = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4'];

interface Row {
  readonly name: string;
  readonly pgn: string;
  readonly side?: Side;
  /** The moves to the current move. */
  readonly current?: readonly string[];
  readonly clicks?: readonly string[];
  readonly list: readonly string[];
}

const ROWS: readonly Row[] = [
  // R-254: the main line inline, each run a block, then the line goes on.
  {
    name: 'writes the main line as one stretch when nothing branches off',
    pgn: '1. e4 c5 2. Nf3 e6 *',
    list: ['1. e4 c5 2. Nf3 e6'],
  },
  {
    name: 'breaks the main line at each run, which goes on with its number',
    pgn: TAIMANOV,
    side: 'black',
    list: [
      '1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nc3 Qc7 6. Be3',
      '(6. Be2 a6 7. O-O [+1] 7... Nf6) (6. g3 a6)',
      '6... a6 7. Qd2 Nf6',
    ],
  },
  // R-255, R-262: a nested run folds to a "+N" badge after its move.
  {
    name: 'folds a nested run to a badge counting its lines, nested ones by their leaves',
    pgn: NESTED,
    list: ['1. e4 e5', '(1... c5 2. Nf3 d6 [+3] 3. d4)', '2. Nf3'],
  },
  {
    name: 'counts each block of a nested run as a line',
    pgn: '1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6) (2... e6) 3. d4) 2. Nf3 *',
    list: ['1. e4 e5', '(1... c5 2. Nf3 d6 [+2] 3. d4)', '2. Nf3'],
  },
  {
    name: 'opens a nested run on a click, after a fold control, its own runs folded',
    pgn: NESTED,
    clicks: ['[+3]'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 [fold] (2... Nc6 3. d4 cxd4 [+1]) (2... e6) 3. d4)',
      '2. Nf3',
    ],
  },
  {
    name: 'opens a run nested deeper on its own click',
    pgn: NESTED,
    clicks: ['[+3]', '[+1]'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 [fold] (2... Nc6 3. d4 cxd4 [fold] (3... e6)) (2... e6) 3. d4)',
      '2. Nf3',
    ],
  },
  {
    name: 'folds an opened run again on its fold control',
    pgn: NESTED,
    clicks: ['[+3]', '[fold]'],
    list: ['1. e4 e5', '(1... c5 2. Nf3 d6 [+3] 3. d4)', '2. Nf3'],
  },
  {
    name: 'opens a nested run by itself, with no fold control, while it holds the current move',
    pgn: NESTED,
    current: ['e4', 'c5', 'Nf3', 'e6'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 [+1]) (2... e6) 3. d4)',
      '2. Nf3',
    ],
  },
  {
    name: 'opens a nested run by itself while the current move is in the middle of one of its blocks',
    pgn: NESTED,
    current: ['e4', 'c5', 'Nf3', 'Nc6', 'd4'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 [+1]) (2... e6) 3. d4)',
      '2. Nf3',
    ],
  },
  {
    name: 'opens every run on the way to a current move nested deeper',
    pgn: NESTED,
    current: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'e6'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 (3... e6)) (2... e6) 3. d4)',
      '2. Nf3',
    ],
  },
  ...[
    ['e4', 'c5'],
    ['e4', 'c5', 'Nf3'],
    ['e4', 'c5', 'Nf3', 'd6'],
    ['e4', 'c5', 'Nf3', 'd6', 'd4'],
    // The main line's move of the same SAN is another move.
    ['e4', 'e5', 'Nf3'],
  ].map((current): Row => ({
    name: `keeps a nested run folded with the current move at ${current.join(' ')}`,
    pgn: NESTED,
    current,
    list: ['1. e4 e5', '(1... c5 2. Nf3 d6 [+3] 3. d4)', '2. Nf3'],
  })),
  // R-261: a long first-level variation shows its first 6 half-moves.
  {
    name: 'shortens a long first-level variation to 6 half-moves, its runs among them kept',
    pgn: LONG,
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 [... 5 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'opens the rest on a click, after a fold control, Black’s first move numbered',
    pgn: LONG,
    clicks: ['[... 5 more]'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 [fold] 4... Nf6 5. Nc3 a6 [+1] 6. Be3 e5)',
      '2. Nf3',
    ],
  },
  {
    name: 'shortens the variation again on its fold control',
    pgn: LONG,
    clicks: ['[... 5 more]', '[fold]'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 [... 5 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'keeps the rest shortened and a run among the shown moves folded on their own clicks',
    pgn: LONG,
    clicks: ['[+1]'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [fold] (3... Nf6 4. Nc3) 4. Nxd4 [... 5 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'writes the whole variation as one line while the current move is in the rest',
    pgn: LONG,
    current: [...C5_LINE, 'Nxd4', 'Nf6'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 Nf6 5. Nc3 a6 [+1] 6. Be3 e5)',
      '2. Nf3',
    ],
  },
  {
    name: 'writes the whole variation as one line while the current move is its last hidden one',
    pgn: LONG,
    current: [...C5_LINE, 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 Nf6 5. Nc3 a6 [+1] 6. Be3 e5)',
      '2. Nf3',
    ],
  },
  {
    name: 'writes the whole variation while the current move is in a run of the rest',
    pgn: LONG,
    current: [...C5_LINE, 'Nxd4', 'Nf6', 'Nc3', 'Nc6'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 Nf6 5. Nc3 a6 (5... Nc6) 6. Be3 e5)',
      '2. Nf3',
    ],
  },
  {
    name: 'keeps the variation shortened with the current move at its last shown move',
    pgn: LONG,
    current: [...C5_LINE, 'Nxd4'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4 [... 5 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'opens a run among the shown moves alone while it holds the current move',
    pgn: LONG,
    current: [...C5_LINE.slice(0, -1), 'Nf6', 'Nc3'],
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 (3... Nf6 4. Nc3) 4. Nxd4 [... 5 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'shows a variation of 7 half-moves as 6 and 1 more',
    pgn: '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6) 2. Nf3 *',
    list: [
      '1. e4 e5',
      '(1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 [... 1 more])',
      '2. Nf3',
    ],
  },
  {
    name: 'hides nothing of a variation of 6 half-moves, its runs not counted',
    pgn: '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 (3... Nf6) 4. Nxd4) 2. Nf3 *',
    list: ['1. e4 e5', '(1... c5 2. Nf3 d6 3. d4 cxd4 [+1] 4. Nxd4)', '2. Nf3'],
  },
];

describe('moveListLayout', () => {
  it.each(ROWS)('$name', (row) => {
    expect(listAfter(row)).toEqual(row.list);
  });

  it('has no items for an empty chapter', () => {
    expect(moveListLayout([], [], new Set())).toEqual([]);
  });

  it('gives each block its depth: 0 off the main line, one more per nesting', () => {
    const graph = graphOf(NESTED);
    const tokens = lineTokens(chapterTree(graph, 'c1'), 0, []);
    const current = pathOf(graph, ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'e6']);
    /** Each block, nested ones after it, as its depth and its first item. */
    const depths = (items: readonly InlineItem[]): string[] =>
      items.flatMap((item) => {
        if (item.kind !== 'block') return [];
        const [first] = item.items;
        const head = first === undefined ? '' : inlineText(first);
        return [`${String(item.depth)}:(${head}`, ...depths(item.items)];
      });
    const runs = moveListLayout(tokens, current, new Set()).flatMap((item) =>
      item.kind === 'run' ? depths(item.blocks) : [],
    );
    expect(runs).toEqual([
      '0:(1... c5',
      '1:(2... Nc6',
      '2:(3... e6',
      '1:(2... e6',
    ]);
  });

  it('keys a shortened variation and the runs inside it apart', () => {
    const graph = graphOf(LONG);
    const tokens = lineTokens(chapterTree(graph, 'c1'), 0, []);
    const [, run] = moveListLayout(tokens, [], new Set());
    const keys =
      run?.kind === 'run' ? controlsOf(run.blocks).map(([, key]) => key) : [];
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });
});
