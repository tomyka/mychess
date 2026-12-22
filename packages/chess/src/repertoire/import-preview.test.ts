import { describe, expect, it } from 'vitest';
import type { VariationTitles } from '../pgn/export-pgn';
import { importPgn, type ImportedRepertoire } from '../pgn/import-pgn';
import { imported } from '../pgn/test-support';
import type { Side } from './graph';
import {
  importPreview,
  unselectedPreview,
  type ImportPreviewBody,
} from './import-preview';
import { mergeInto } from './merge';
import { summarize } from './summary';

const ADVANCE = '1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 *';
const CLASSICAL = '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 *';
const TWO_KNIGHTS = '1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 *';
const ANNOTATED_ADVANCE =
  '1. e4 c6 2. d4 d5 3. e5 { Space } Bf5 $14 4. Nf3 { Quiet } e6 *';

const games = (...texts: string[]): string => texts.join('\n\n');

/**
 * Titles that tell how many variations the repertoire holds, so a merge
 * renames every variation that was there: what R-159 lists is observable.
 */
const COUNTED: VariationTitles = (graph) => (variation) =>
  `${variation.id} of ${String(graph.variations.length)}`;

/** Titles no merge changes. */
const BY_ID: VariationTitles = () => (variation) => variation.id;

/** The preview of `text` as a new repertoire. */
const asNew = (
  text: string,
  side: Side = 'black',
  title: VariationTitles = COUNTED,
): ImportPreviewBody =>
  importPreview({ imported: imported(text, side), merge: null, title });

/** The preview of merging `text` into the repertoire `existing` imports to. */
function merging(
  existing: string,
  text: string,
  options: { readonly side?: Side; readonly title?: VariationTitles } = {},
): ImportPreviewBody {
  const side = options.side ?? 'black';
  const before = imported(existing, side).graph;
  const file: ImportedRepertoire = imported(text, side);
  const merged = mergeInto(before, file);
  if (!merged.ok) throw new Error(merged.refusal.reason);
  return importPreview({
    imported: file,
    merge: { before, merged: merged.value },
    title: options.title ?? COUNTED,
  });
}

describe('importPreview of a new repertoire (R-64)', () => {
  it('shows what the file holds, every variation titled as the file names it', () => {
    const file = games(ADVANCE, CLASSICAL, TWO_KNIGHTS);
    expect(asNew(file)).toEqual({
      summary: summarize(imported(file, 'black').graph),
      variations: ['c1 of 3', 'c2 of 3', 'c3 of 3'],
      renamed: [],
      skipped: [],
      annotations: [],
      added: null,
      games: imported(file, 'black').games,
      refusal: null,
    });
  });

  it('lists no annotations: its comments come with its moves', () => {
    const preview = asNew(ANNOTATED_ADVANCE);
    expect(preview.annotations).toEqual([]);
    expect(preview.added).toBeNull();
  });
});

describe('importPreview skipped games (R-54, R-64)', () => {
  it('numbers a second answer for its side and keeps any other move as written', () => {
    const file = games(
      '1. e4 e5 2. Nf3 *',
      '1. e4 e5 2. Bc4 *',
      '1. e4 e5 2. Kxx *',
    );
    expect(asNew(file, 'white').skipped).toEqual([
      { game: 2, reason: 'pgn.secondAnswer', moveText: '2. Bc4' },
      { game: 3, reason: 'pgn.illegalMove', moveText: 'Kxx' },
    ]);
  });

  it('numbers a second answer of Black with its dots', () => {
    const file = games('1. e4 c6 *', '1. e4 c5 *');
    expect(asNew(file).skipped).toEqual([
      { game: 2, reason: 'pgn.secondAnswer', moveText: '1... c5' },
    ]);
  });

  it('names no move for a game left out without one', () => {
    const file = games('1. e4 c6 *', '[Event "Empty"]\n\n*');
    expect(asNew(file).skipped).toEqual([
      { game: 2, reason: 'pgn.noMoves', moveText: null },
    ]);
  });

  it('lists the import’s and the merge’s skips together, in game order', () => {
    // Game 1 answers 1. e4 apart from the repertoire (the merge skips it);
    // game 2 does not replay (the import skips it).
    const file = games('1. e4 e5 *', '1. e4 Kxx *', '1. d4 d5 *');
    expect(merging('1. e4 c6 *', file).skipped).toEqual([
      { game: 1, reason: 'pgn.secondAnswer', moveText: '1... e5' },
      { game: 2, reason: 'pgn.illegalMove', moveText: 'Kxx' },
    ]);
  });
});

describe('importPreview of a merge (R-101, R-158, R-159)', () => {
  it('counts the file alone, not the merged repertoire', () => {
    expect(merging(games(CLASSICAL, TWO_KNIGHTS), ADVANCE).summary).toEqual(
      summarize(imported(ADVANCE, 'black').graph),
    );
  });

  it('titles only the variations the merge adds, as the merged repertoire names them', () => {
    const preview = merging(CLASSICAL, games(ADVANCE, TWO_KNIGHTS));
    expect(preview.variations).toEqual(['c2 of 3', 'c3 of 3']);
  });

  it('lists each existing variation whose title the merge changes, old and new', () => {
    expect(merging(games(CLASSICAL, TWO_KNIGHTS), ADVANCE).renamed).toEqual([
      { from: 'c1 of 2', to: 'c1 of 3' },
      { from: 'c2 of 2', to: 'c2 of 3' },
    ]);
  });

  it('leaves out the existing variations whose title stays', () => {
    const onlyFirst: VariationTitles = (graph) => (variation) =>
      variation.id === 'c1'
        ? `c1 of ${String(graph.variations.length)}`
        : variation.id;
    const preview = merging(games(CLASSICAL, TWO_KNIGHTS), ADVANCE, {
      title: onlyFirst,
    });
    expect(preview.renamed).toEqual([{ from: 'c1 of 2', to: 'c1 of 3' }]);
    expect(merging(CLASSICAL, ADVANCE, { title: BY_ID }).renamed).toEqual([]);
  });

  it('says what the merge adds: its variations and moves', () => {
    // The Advance shares 1. e4 c6 2. d4 d5 with the Classical: four new moves.
    expect(merging(CLASSICAL, ADVANCE)).toMatchObject({
      added: { variations: 1, moves: 4, annotated: 0 },
      annotations: [],
      refusal: null,
    });
  });
});

describe('importPreview added comments and NAGs (R-175, R-176)', () => {
  it('lists the comments and NAGs a file adds to the moves already there, and takes it', () => {
    const preview = merging(ADVANCE, ANNOTATED_ADVANCE);
    expect(preview.refusal).toBeNull();
    expect(preview.variations).toEqual([]);
    expect(preview.added).toEqual({ variations: 0, moves: 0, annotated: 3 });
    expect(preview.annotations).toEqual([
      { move: '3. e5', comment: 'Space' },
      { move: '3... Bf5 ⩲', comment: null },
      { move: '4. Nf3', comment: 'Quiet' },
    ]);
  });

  it('numbers the moves of a White repertoire too', () => {
    const preview = merging('1. e4 c6 2. d4 *', '1. e4 c6 { Caro } 2. d4! *', {
      side: 'white',
    });
    expect(preview.annotations).toEqual([
      { move: '1... c6', comment: 'Caro' },
      { move: '2. d4!', comment: null },
    ]);
  });

  it('leaves out a move that gains only a NAG with no glyph, yet takes the file (#335)', () => {
    const preview = merging(
      ADVANCE,
      '1. e4 c6 2. d4 d5 3. e5 $146 Bf5 $14 4. Nf3 e6 *',
    );
    // $146 ("novelty") has no glyph: listing 3. e5 would show nothing new.
    expect(preview.annotations).toEqual([
      { move: '3... Bf5 ⩲', comment: null },
    ]);
    // The count says what the list shows.
    expect(preview.added).toEqual({ variations: 0, moves: 0, annotated: 1 });
    expect(preview.refusal).toBeNull();
    const only = merging(ADVANCE, '1. e4 c6 2. d4 d5 3. e5 $146 *');
    expect(only.annotations).toEqual([]);
    expect(only.added).toEqual({ variations: 0, moves: 0, annotated: 0 });
    // Still something to add: Import stays enabled (R-115).
    expect(only.refusal).toBeNull();
  });

  it('lists none when the repertoire already has them, and refuses the file (R-115)', () => {
    const preview = merging(ANNOTATED_ADVANCE, ANNOTATED_ADVANCE);
    expect(preview).toMatchObject({
      refusal: 'pgn.nothingToAdd',
      variations: [],
      renamed: [],
      annotations: [],
      added: { variations: 0, moves: 0, annotated: 0 },
    });
    expect(preview.summary.moves).toBe(8);
  });
});

describe('importPreview of a selection of the file (R-324)', () => {
  const FILE = games(
    `[Event "Advance"]\n\n${ADVANCE}`,
    `[Event "Test 1"]\n\n${CLASSICAL}`,
  );

  it('lists the file’s games, each as selected or not, for a new repertoire and a merge', () => {
    const selected = importPgn(FILE, 'black', 'default');
    if (!selected.ok) throw new Error(selected.refusal.reason);
    const preview = importPreview({
      imported: selected.value,
      merge: null,
      title: BY_ID,
    });
    expect(preview.games.map((g) => [g.game, g.selected])).toEqual([
      [1, true],
      [2, false],
    ]);
    const merged = merging(TWO_KNIGHTS, FILE);
    expect(merged.games.map((g) => [g.game, g.selected])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it('shows a selection of no game as nothing held, every game listed, and refused', () => {
    const none = importPgn(games(FILE, '1. e4 c6 2. Ke3 *'), 'white', []);
    if (none.ok || none.refusal.reason !== 'pgn.noGameSelected') {
      throw new Error('expected no game selected');
    }
    const preview = unselectedPreview(none.refusal, 'white');
    expect(preview).toEqual({
      summary: summarize({ side: 'white', variations: [], moves: [] }),
      variations: [],
      renamed: [],
      skipped: [{ game: 3, reason: 'pgn.illegalMove', moveText: 'Ke3' }],
      annotations: [],
      added: null,
      games: none.refusal.games,
      refusal: 'pgn.noGameSelected',
    });
    expect(preview.games).toHaveLength(2);
  });
});
