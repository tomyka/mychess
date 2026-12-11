import { Chess } from 'chess.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { positionKey } from '../position-key';
import { addMove, editComment, setMarks } from '../repertoire/edit';
import {
  moveKey,
  type Variation,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { exportPgn } from './export-pgn';
/** The D-M1-2 persona file (comments, `$1` and `$14`), shared with the db and web tests. */
import KATALONU from './fixtures/persona-katalonu.pgn?raw';
import { importPgn } from './import-pgn';
import { imported, must, AFTER_E4_E5_TAG, START } from './test-support';

/**
 * Property runs, bounded so each property stays well under two seconds
 * under coverage instrumentation.
 */
const RUNS = { numRuns: 25 };

const graphOf = (text: string, side: Side = 'white'): RepertoireGraph =>
  imported(text, side).graph;

const normalise = (g: {
  moves: readonly {
    from: string;
    san: string;
    arrows: unknown;
    circles: unknown;
    comment: string | null;
    nags: readonly number[];
    variations: readonly string[];
  }[];
}) =>
  g.moves
    .map((m) =>
      JSON.stringify([
        m.from,
        m.san,
        m.arrows,
        m.circles,
        m.comment,
        m.nags,
        m.variations,
      ]),
    )
    .sort();

const withVariations = (
  graph: RepertoireGraph,
  edit: (variation: Variation) => Variation,
): RepertoireGraph => ({ ...graph, variations: graph.variations.map(edit) });

describe('exportPgn', () => {
  it('writes one game per variation with intro, marks and sidelines', () => {
    const r = importPgn(
      '[Event "Italian"]\n\n{ Intro } 1. e4 { [%cal Gg1f3] } e5 (1... c5 2. Nf3) 2. Nf3 *',
      'white',
    );
    if (!r.ok) throw new Error('import failed');
    const pgn = exportPgn(r.value.graph);
    expect(pgn).toContain('[Event "C40"]');
    expect(pgn).toContain('{ Intro }');
    expect(pgn).toContain('[%cal Gg1f3]');
    expect(pgn).toContain('(1... c5 2. Nf3)');
  });

  it('writes the exact text of a variation', () => {
    const graph = graphOf(
      '[Event "Italian"]\n\n{ Intro } 1. e4 { [%cal Gg1f3,Rf1c4] [%csl Bd5] } e5 (1... c5 2. Nf3) (1... e6) 2. Nf3 *\n\n[Event "Sicilian"]\n\n1. e4 c5 2. Nf3 d6 *',
    );
    expect(exportPgn(graph)).toBe(
      [
        '[Event "C40"]',
        '[Result "*"]',
        '',
        '{ Intro } 1. e4 { [%cal Gg1f3,Rf1c4] [%csl Bd5] } e5 (1... c5 2. Nf3) (1... e6) 2. Nf3 *',
        '',
        '[Event "B50"]',
        '[Result "*"]',
        '',
        '1. e4 { [%cal Gg1f3,Rf1c4] [%csl Bd5] } c5 2. Nf3 d6 *',
      ].join('\n'),
    );
  });

  it('writes a comment before the marks in one brace comment', () => {
    const graph = graphOf('1. e4 { Best [%cal Gg1f3] } e5 { Solid } *');
    expect(exportPgn(graph)).toContain(
      '1. e4 { Best [%cal Gg1f3] } e5 { Solid } *',
    );
  });

  it('writes a comment with arrows and circles in that order', () => {
    const graph = graphOf('1. e4 { [%csl Gd4] Best [%cal Gg1f3] } *');
    expect(exportPgn(graph)).toContain(
      '1. e4 { Best [%cal Gg1f3] [%csl Gd4] } *',
    );
  });

  it('names variations through the title option', () => {
    const graph = graphOf('1. e4 e5 *');
    const titled = exportPgn(graph, {
      title: () => (c) => `Atvirasis debiutas ${c.id}`,
    });
    expect(titled).toContain('[Event "Atvirasis debiutas c1"]');
    expect(titled).not.toContain('C20');
  });

  it('builds the title from the repertoire being exported (R-216)', () => {
    const graph = graphOf('1. e4 e5 *\n\n1. d4 d5 *', 'black');
    const seen: RepertoireGraph[] = [];
    const titled = exportPgn(graph, {
      title: (g) => {
        seen.push(g);
        return (c) => `${c.id}/${String(g.variations.length)}`;
      },
    });
    expect(titled).toContain('[Event "c1/2"]');
    expect(titled).toContain('[Event "c2/2"]');
    expect(seen).toEqual([graph]);
  });

  it('escapes a title like any tag value', () => {
    const graph = graphOf('1. e4 e5 *');
    expect(exportPgn(graph, { title: () => () => 'A "B"' })).toContain(
      '[Event "A \\"B\\""]',
    );
  });

  it('writes several circles in one command', () => {
    const graph = graphOf('1. e4 { [%csl Gd4,Re5] } *');
    expect(exportPgn(graph)).toContain('1. e4 { [%csl Gd4,Re5] } *');
  });

  it('numbers a Black move after a sideline, and a FEN start', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const graph = graphOf(
      `[FEN "${fen}"]\n\n1... c5 2. Nf3 (2. c3 d5) 2... d6 *`,
      'black',
    );
    expect(exportPgn(graph)).toBe(
      [
        '[Event "Variation 1"]',
        '[SetUp "1"]',
        `[FEN "${positionKey(fen)} 0 1"]`,
        '[Result "*"]',
        '',
        '1... c5 2. Nf3 (2. c3 d5) 2... d6 *',
      ].join('\n'),
    );
  });

  it('numbers from 1 whatever the source FEN counters, as its FEN tag says', () => {
    // A position key drops the move counters, so the exported FEN tag ends
    // "0 1" and the movetext numbering starts at 1 to match it.
    const fen =
      'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 12';
    const graph = graphOf(`[FEN "${fen}"]\n\n12. Bb5 a6 *`, 'white');
    expect(exportPgn(graph)).toContain(
      `[FEN "${positionKey(fen)} 0 1"]\n[Result "*"]\n\n1. Bb5 a6 *`,
    );
  });

  it('names a variation by its custom name, header name or ECO code', () => {
    const graph = graphOf('1. e4 e5 *');
    const named = (nameSource: Variation['nameSource']) =>
      exportPgn(withVariations(graph, (c) => ({ ...c, nameSource })));
    expect(named({ kind: 'custom', name: 'My "e4"\\' })).toContain(
      '[Event "My \\"e4\\"\\\\"]',
    );
    expect(named({ kind: 'header', name: 'Open' })).toContain('[Event "Open"]');
    expect(named({ kind: 'eco', eco: 'C20' })).toContain('[Event "C20"]');
    expect(named({ kind: 'index', number: 7 })).toContain(
      '[Event "Variation 7"]',
    );
  });

  it('keeps an escaped name and an intro with a brace through a round trip', () => {
    // A game from a set-up position is not classified, so the re-import keeps
    // the header name.
    const graph = withVariations(
      graphOf(`${AFTER_E4_E5_TAG}\n\n2. a3 c5 *`),
      (c) => ({
        ...c,
        intro: 'Close } early',
        nameSource: { kind: 'custom', name: 'A "B" \\ C' },
      }),
    );
    const again = must(graphOf(exportPgn(graph)).variations[0]);
    expect(again.nameSource).toEqual({ kind: 'header', name: 'A "B" \\ C' });
    expect(again.intro).toBe('Close early');
  });

  it('writes the main line in full when a sideline transposes into it', () => {
    const graph = graphOf('1. e4 e6 (1... d6 2. d4 e6 3. Nc3 Nf6) 2. d4 d6 *');
    expect(exportPgn(graph)).toContain(
      '1. e4 e6 (1... d6 2. d4 e6) 2. d4 d6 3. Nc3 Nf6 *',
    );
  });

  it('writes each position of a transposition once', () => {
    const graph = graphOf(
      '1. d4 (1. c4 e6 2. d4 Nf6 3. Nc3 Bb4) 1... Nf6 2. c4 e6 3. Nc3 Bb4 *',
      'black',
    );
    expect(graph.moves).toHaveLength(10);
    expect(exportPgn(graph)).toContain(
      '1. d4 (1. c4 e6 2. d4 Nf6) 1... Nf6 2. c4 e6 3. Nc3 Bb4 *',
    );
  });

  it('ends a line that repeats a position', () => {
    const graph = graphOf('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 *');
    expect(graph.moves).toHaveLength(4);
    expect(exportPgn(graph)).toContain('1. Nf3 Nf6 2. Ng1 Ng8 *');
  });

  it('writes a variation without moves as an empty game', () => {
    // Renaming the variation's id leaves 1. a3 in no variation, so the variation has
    // no moves; a variation without moves is too short to classify (R-104) and
    // keeps its number.
    const graph = withVariations(graphOf('1. a3 *'), (c) => ({
      ...c,
      id: 'other',
      nameSource: { kind: 'index', number: 1 },
    }));
    expect(exportPgn(graph)).toBe('[Event "Variation 1"]\n[Result "*"]\n\n*');
  });

  // Hundreds of import/export round trips: about 2s alone, over 5s when the
  // gate's suites share the machine, so the timeout is only a sanity bound.
  it('round-trips random legal repertoires', { timeout: 30_000 }, () => {
    const line = fc
      .array(fc.nat(40), { minLength: 1, maxLength: 12 })
      .map((choices) => {
        const chess = new Chess();
        const sans: string[] = [];
        for (const c of choices) {
          const legal = chess.moves();
          if (legal.length === 0) break;
          const san = must(legal[c % legal.length]);
          chess.move(san);
          sans.push(san);
        }
        return sans;
      });
    const pgnOf = (sans: readonly string[]) =>
      sans
        .map((s, i) => (i % 2 === 0 ? `${String(i / 2 + 1)}. ${s}` : s))
        .join(' ') + ' *';
    expect(() => {
      fc.assert(
        fc.property(line, (sans) => {
          const pgn = pgnOf(sans);
          const first = importPgn(pgn, 'white');
          if (!first.ok) return false;
          const again = importPgn(exportPgn(first.value.graph), 'white');
          return (
            again.ok &&
            JSON.stringify(normalise(again.value.graph)) ===
              JSON.stringify(normalise(first.value.graph))
          );
        }),
        RUNS,
      );
    }).not.toThrow();
    expect(() => {
      fc.assert(
        fc.property(fc.array(line, { minLength: 1, maxLength: 4 }), (games) => {
          const pgn = games.map(pgnOf).join('\n\n');
          for (const side of ['white', 'black'] as const) {
            const first = importPgn(pgn, side);
            if (!first.ok) return false;
            const again = importPgn(exportPgn(first.value.graph), side);
            if (!again.ok) return false;
            if (
              JSON.stringify(normalise(again.value.graph)) !==
              JSON.stringify(normalise(first.value.graph))
            ) {
              return false;
            }
          }
          return true;
        }),
        RUNS,
      );
    }).not.toThrow();
  });

  // About 0.5s alone; every builder move also names its variation from the
  // taxonomy (R-104), so under the gate's shared load it can pass 5s. The
  // timeout is a sanity bound, as for the property above.
  it(
    'round-trips random branching repertoires with marks (R-123)',
    {
      timeout: 30_000,
    },
    () => {
      const COLORS = ['G', 'R', 'Y', 'B'] as const;
      const COMMENTS = [
        'Idea: d4',
        'Kodėl ne?',
        'Plan { braces } [%cal Ge2e4] gone',
      ] as const;
      // Each step: a move choice, and whether (and in which colour) to mark it.
      const step = fc.tuple(fc.nat(40), fc.nat(7));
      const branch = fc.tuple(
        fc.nat(2),
        fc.array(step, { minLength: 1, maxLength: 10 }),
      );
      const repertoire = fc.tuple(
        fc.constantFrom<Side>('white', 'black'),
        fc.array(branch, { minLength: 1, maxLength: 8 }),
      );

      /** The squares a move is played between. */
      interface Square {
        readonly from: string;
        readonly to: string;
      }

      /** `graph` with a step's arrows, circles and comment on the move just added. */
      const annotate = (
        graph: RepertoireGraph,
        variationId: string,
        at: { readonly from: string; readonly san: string },
        { squares, mark }: { readonly squares: Square; readonly mark: number },
      ): RepertoireGraph => {
        let annotated = graph;
        const color = COLORS[mark];
        if (color !== undefined) {
          const arrows = [{ from: squares.from, to: squares.to, color }];
          const circles = mark % 2 === 0 ? [{ square: squares.to, color }] : [];
          const marked = setMarks(annotated, variationId, at, {
            arrows,
            circles,
          });
          if (marked.ok) annotated = marked.value;
        }
        if (mark % 2 === 0) return annotated;
        const text = COMMENTS[mark % COMMENTS.length] ?? '';
        const commented = editComment(
          annotated,
          moveKey(at.from, at.san),
          text,
        );
        if (!commented.ok) throw new Error(commented.refusal.reason);
        return commented.value;
      };

      const addLine = (
        start: RepertoireGraph,
        variationId: string,
        steps: readonly (readonly [number, number])[],
      ): RepertoireGraph => {
        let graph = start;
        const chess = new Chess();
        for (const [choice, mark] of steps) {
          const legal = chess.moves({ verbose: true });
          if (legal.length === 0) break;
          const move = must(legal[choice % legal.length]);
          const from = positionKey(chess.fen());
          const added = addMove(graph, variationId, from, move.san);
          if (!added.ok) break;
          chess.move(move.san);
          const at = { from, san: move.san };
          graph = annotate(added.value, variationId, at, {
            squares: move,
            mark,
          });
        }
        return graph;
      };

      /** Each move with its variations as indexes, so renumbered ids compare equal. */
      const canonical = (graph: RepertoireGraph) => {
        const ids = graph.variations.map((c) => c.id);
        return graph.moves
          .map((m) =>
            JSON.stringify([
              m.from,
              m.san,
              m.arrows,
              m.circles,
              m.comment,
              m.variations.map((c) => ids.indexOf(c)).sort(),
            ]),
          )
          .sort();
      };

      expect(() => {
        fc.assert(
          fc.property(repertoire, ([side, branches]) => {
            const variations: Variation[] = [1, 2, 3].map((number) => ({
              id: `c${String(number)}`,
              rootKey: START,
              intro: null,
              nameSource: { kind: 'index', number },
            }));
            let graph: RepertoireGraph = { side, variations, moves: [] };
            for (const [variation, steps] of branches) {
              graph = addLine(graph, `c${String(variation + 1)}`, steps);
            }
            // A variation without moves exports as an empty game, which the import skips.
            graph = {
              ...graph,
              variations: graph.variations.filter((c) =>
                graph.moves.some((m) => m.variations.includes(c.id)),
              ),
            };
            const again = importPgn(exportPgn(graph), side);
            return (
              again.ok &&
              again.value.skipped.length === 0 &&
              JSON.stringify(canonical(again.value.graph)) ===
                JSON.stringify(canonical(graph))
            );
          }),
          RUNS,
        );
      }).not.toThrow();
    },
  );
});

describe('exportPgn: NAGs (R-175)', () => {
  it('writes each NAG as $n after the SAN and before the comment', () => {
    const graph = graphOf('1. e4! { Best } e5 $14 $146 2. Nf3?! *');
    expect(exportPgn(graph)).toContain(
      '1. e4 $1 { Best } e5 $14 $146 2. Nf3 $6 *',
    );
  });

  it('writes the NAGs of a sideline move', () => {
    const graph = graphOf('1. e4 e5 (1... c5 $5 2. Nf3) 2. Nf3 *');
    expect(exportPgn(graph)).toContain('(1... c5 $5 2. Nf3)');
  });

  it('round-trips the persona Catalan file with its NAGs and comments', () => {
    const first = graphOf(KATALONU);
    const qxc4 = must(first.moves.find((m) => m.san === 'Qxc4'));
    const ba8 = must(first.moves.find((m) => m.san === 'Ba8'));
    expect([qxc4.nags, ba8.nags]).toEqual([[1], [14]]);
    const e4 = must(
      first.moves.find((m) => m.comment?.startsWith('Centras') === true),
    );
    expect([e4.san, e4.nags]).toEqual(['e4', [1]]);
    const pgn = exportPgn(first);
    expect(pgn).toContain('8. Qxc4 $1 b5');
    expect(pgn).toContain(
      '18. e4 $1 { Centras, kol juodieji nebaigė vystymosi. } b4',
    );
    const again = graphOf(pgn);
    expect(normalise(again)).toEqual(normalise(first));
    expect(again.variations.map((c) => c.intro)).toEqual(
      first.variations.map((c) => c.intro),
    );
  });
});

describe('exportPgn: NAG round trip', () => {
  it('reads back the NAGs it writes, for any NAGs on any line', () => {
    const annotatedLine = fc
      .array(
        fc.tuple(
          fc.nat(40),
          fc.array(fc.integer({ min: 1, max: 255 }), { maxLength: 3 }),
        ),
        { minLength: 1, maxLength: 10 },
      )
      .map((steps) => {
        const chess = new Chess();
        const parts: string[] = [];
        for (const [i, [choice, nags]] of steps.entries()) {
          const legal = chess.moves();
          if (legal.length === 0) break;
          const san = must(legal[choice % legal.length]);
          chess.move(san);
          const number = i % 2 === 0 ? `${String(i / 2 + 1)}. ` : '';
          const written = nags.map((n) => ` $${String(n)}`).join('');
          parts.push(`${number}${san}${written}`);
        }
        return `${parts.join(' ')} *`;
      });
    expect(() => {
      fc.assert(
        fc.property(annotatedLine, (pgn) => {
          const first = graphOf(pgn);
          const again = graphOf(exportPgn(first));
          return (
            JSON.stringify(normalise(again)) ===
            JSON.stringify(normalise(first))
          );
        }),
        RUNS,
      );
    }).not.toThrow();
  });
});
