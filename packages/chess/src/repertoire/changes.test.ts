import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { Result } from '../result';
import {
  graphChanges,
  netMoveChanges,
  nothingChanged,
  playerMoveChanges,
} from './changes';
import {
  addMove,
  editComment,
  removeVariation,
  removeMove,
  renameVariation,
  setMarks,
  type EditRefusal,
} from './edit';
import { moveKey, splitMoveKey, type RepertoireGraph } from './graph';

function graphOf(text: string): RepertoireGraph {
  const r = importPgn(text, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}
function ok(r: Result<RepertoireGraph, EditRefusal>): RepertoireGraph {
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value;
}

const base = graphOf(
  '[Event "A"]\n\n1. e4 e5 2. Nf3 *\n\n[Event "B"]\n\n1. e4 c5 *',
);
const START = base.variations[0]?.rootKey ?? '';
const keyOf = (san: string) => {
  const m = base.moves.find((x) => x.san === san);
  if (m === undefined) throw new Error(san);
  return moveKey(m.from, m.san);
};
const toOf = (graph: RepertoireGraph, san: string) =>
  graph.moves.find((m) => m.san === san)?.to ?? '';

const EMPTY = {
  addedVariations: [],
  removedVariationIds: [],
  changedVariations: [],
  addedMoves: [],
  removedMoveKeys: [],
  commentChanges: [],
  addedLinks: [],
  removedLinks: [],
};

describe('graphChanges', () => {
  it('finds nothing between a graph and itself', () => {
    expect(graphChanges(base, base)).toEqual(EMPTY);
  });

  it('finds an added move with its variations, and the variation its moves renamed', () => {
    const after = ok(addMove(base, 'c1', toOf(base, 'Nf3'), 'Nc6'));
    const d = graphChanges(base, after);
    expect(d.addedMoves.map((m) => [m.san, m.variations])).toEqual([
      ['Nc6', ['c1']],
    ]);
    // R-104: an ECO-named variation follows its moves (C40 -> C44).
    expect(d.changedVariations.map((c) => [c.id, c.nameSource])).toEqual([
      ['c1', { kind: 'eco', eco: 'C44' }],
    ]);
    expect({ ...d, addedMoves: [], changedVariations: [] }).toEqual(EMPTY);
  });

  it('finds a changed comment and changed marks as comment changes, nothing else', () => {
    let after = ok(editComment(base, keyOf('e4'), 'Best'));
    after = ok(
      setMarks(
        after,
        'c1',
        { from: START, san: 'e4' },
        { arrows: [{ from: 'g1', to: 'f3', color: 'G' }], circles: [] },
      ),
    );
    const d = graphChanges(base, after);
    expect(
      d.commentChanges.map((m) => [m.san, m.comment, m.arrows.length]),
    ).toEqual([['e4', 'Best', 1]]);
    expect({ ...d, commentChanges: [] }).toEqual(EMPTY);
  });

  it('finds changed circles alone as a comment change', () => {
    const after = ok(
      setMarks(
        base,
        'c1',
        { from: START, san: 'e4' },
        { arrows: [], circles: [{ square: 'e4', color: 'R' }] },
      ),
    );
    expect(graphChanges(base, after).commentChanges.map((m) => m.san)).toEqual([
      'e4',
    ]);
  });

  it('finds a removed move, and a link removed from a move another variation keeps', () => {
    const after = ok(removeMove(base, 'c2', START, 'e4'));
    const d = graphChanges(base, after);
    expect(d.removedMoveKeys).toEqual([keyOf('c5')]);
    expect(d.removedLinks).toEqual([
      { moveKey: keyOf('e4'), variationId: 'c2' },
    ]);
  });

  it('finds a removed variation without listing the links its removal cascades', () => {
    const d = graphChanges(base, ok(removeVariation(base, 'c2')));
    expect(d.removedVariationIds).toEqual(['c2']);
    expect(d.removedMoveKeys).toEqual([keyOf('c5')]);
    expect(d.removedLinks).toEqual([]);
  });

  it('finds a renamed variation', () => {
    const d = graphChanges(base, ok(renameVariation(base, 'c1', 'Open')));
    expect(d.changedVariations.map((c) => c.nameSource)).toEqual([
      { kind: 'custom', name: 'Open' },
    ]);
  });

  it('finds a variation whose intro alone changed', () => {
    const after = {
      ...base,
      variations: base.variations.map((c) =>
        c.id === 'c2' ? { ...c, intro: 'Sicilian' } : c,
      ),
    };
    expect(
      graphChanges(base, after).changedVariations.map((c) => c.id),
    ).toEqual(['c2']);
  });

  it('finds a link added to an existing move', () => {
    const withC3 = {
      ...base,
      variations: [
        ...base.variations,
        {
          id: 'c3',
          rootKey: START,
          intro: null,
          nameSource: { kind: 'index', number: 3 } as const,
        },
      ],
    };
    const after = ok(addMove(withC3, 'c3', START, 'e4'));
    const d = graphChanges(withC3, after);
    expect(d.addedLinks).toEqual([{ moveKey: keyOf('e4'), variationId: 'c3' }]);
    expect(d.addedVariations).toEqual([]);
  });

  it('finds an added variation', () => {
    const c3 = {
      id: 'c3',
      rootKey: START,
      intro: null,
      nameSource: { kind: 'index', number: 3 } as const,
    };
    const after = { ...base, variations: [...base.variations, c3] };
    expect(graphChanges(base, after)).toEqual({
      ...EMPTY,
      addedVariations: [c3],
    });
  });
});

describe('playerMoveChanges', () => {
  it('lists added and removed player moves with their variations, and counts comment changes', () => {
    let after = ok(addMove(base, 'c1', toOf(base, 'Nf3'), 'Nc6'));
    after = ok(addMove(after, 'c1', toOf(after, 'Nc6'), 'Bb5'));
    after = ok(removeMove(after, 'c2', START, 'e4'));
    after = ok(editComment(after, keyOf('e5'), 'Main'));
    const c = playerMoveChanges(base, after);
    // White's repertoire: Bb5 is a player move, Nc6 is not.
    expect(
      c.added.map((l) => [splitMoveKey(l.moveKey).san, l.variationId]),
    ).toEqual([['Bb5', 'c1']]);
    expect(c.removed).toEqual([]); // e4 stays: variation c1 still holds it
    expect(c.commentsChanged).toBe(1);
  });

  it('counts a move whose NAGs changed as a comment change (spec decision 5)', () => {
    const after: RepertoireGraph = {
      ...base,
      moves: base.moves.map((m) => (m.san === 'e5' ? { ...m, nags: [14] } : m)),
    };
    expect(graphChanges(base, after).commentChanges.map((m) => m.nags)).toEqual(
      [[14]],
    );
    expect(playerMoveChanges(base, after)).toEqual({
      added: [],
      removed: [],
      commentsChanged: 1,
    });
  });

  it('lists a removed player move once per variation it was in', () => {
    const after = ok(removeMove(base, 'c1', toOf(base, 'e5'), 'Nf3'));
    expect(playerMoveChanges(base, after).removed).toEqual([
      { moveKey: keyOf('Nf3'), variationId: 'c1' },
    ]);
  });

  it('lists a player move removed from two variations under both', () => {
    const after = ok(removeVariation(ok(removeVariation(base, 'c2')), 'c1'));
    expect(playerMoveChanges(base, after).removed).toEqual([
      { moveKey: keyOf('e4'), variationId: 'c1' },
      { moveKey: keyOf('e4'), variationId: 'c2' },
      { moveKey: keyOf('Nf3'), variationId: 'c1' },
    ]);
  });

  it('lists the moves of a black repertoire from Black', () => {
    const black = importPgn('1. e4 c5 2. Nf3 *', 'black');
    if (!black.ok) throw new Error(black.refusal.reason);
    const g = black.value.graph;
    const after = ok(addMove(g, 'c1', toOf(g, 'Nf3'), 'd6'));
    const c5 = g.moves.find((m) => m.san === 'c5');
    expect(playerMoveChanges(g, after).added.map((l) => l.moveKey)).toEqual([
      moveKey(toOf(g, 'Nf3'), 'd6'),
    ]);
    const without = ok(removeMove(g, 'c1', toOf(g, 'e4'), 'c5'));
    expect(playerMoveChanges(g, without).removed).toEqual([
      { moveKey: moveKey(c5?.from ?? '', 'c5'), variationId: 'c1' },
    ]);
  });

  it('is empty between a graph and itself', () => {
    expect(playerMoveChanges(base, base)).toEqual({
      added: [],
      removed: [],
      commentsChanged: 0,
    });
  });
});

describe('netMoveChanges', () => {
  const link = (moveKey: string, variationId = 'c1') => ({
    moveKey,
    variationId,
  });

  it('drops a move added and then removed, and a move removed and then added back', () => {
    expect(
      netMoveChanges([
        { added: [link('a')], removed: [link('b')], commentsChanged: 1 },
        {
          added: [link('b'), link('c')],
          removed: [link('a')],
          commentsChanged: 2,
        },
      ]),
    ).toEqual({ added: [link('c')], removed: [], commentsChanged: 3 });
  });

  it('keeps every variation link of a move, from its last step', () => {
    expect(
      netMoveChanges([
        {
          added: [link('a', 'c1'), link('a', 'c2')],
          removed: [],
          commentsChanged: 0,
        },
      ]),
    ).toEqual({
      added: [link('a', 'c1'), link('a', 'c2')],
      removed: [],
      commentsChanged: 0,
    });
  });

  it('keeps a move removed in a later step', () => {
    expect(
      netMoveChanges([
        { added: [link('a')], removed: [], commentsChanged: 0 },
        { added: [], removed: [link('b', 'c2')], commentsChanged: 0 },
      ]),
    ).toEqual({
      added: [link('a')],
      removed: [link('b', 'c2')],
      commentsChanged: 0,
    });
  });

  it('is empty for no steps', () => {
    expect(netMoveChanges([])).toEqual({
      added: [],
      removed: [],
      commentsChanged: 0,
    });
  });
});

describe('nothingChanged', () => {
  const link = { moveKey: 'k', variationId: 'c1' };
  const NONE = { added: [], removed: [], commentsChanged: 0 };

  it('holds for a variation rename, which changes no player move', () => {
    const renamed = ok(renameVariation(base, 'c1', 'Pagrindai'));
    expect(nothingChanged(playerMoveChanges(base, renamed))).toBe(true);
  });

  it.each([
    ['a move added', { ...NONE, added: [link] }],
    ['a move removed', { ...NONE, removed: [link] }],
    ['a comment changed', { ...NONE, commentsChanged: 1 }],
  ])('fails for %s', (_, changes) => {
    expect(nothingChanged(changes)).toBe(false);
  });

  it('holds for no change at all', () => {
    expect(nothingChanged(NONE)).toBe(true);
  });
});
