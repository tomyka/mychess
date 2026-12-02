import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { MoveChanges } from './changes';
import {
  moveKey,
  nextVariationId,
  type Arrow,
  type VariationNameSource,
  type Circle,
  type Side,
} from './graph';
import {
  arrowSchema,
  variationIdSchema,
  variationNameSourceSchema,
  circleSchema,
  marksInputSchema,
  moveChangesSchema,
  moveKeySchema,
  positionKeySchema,
  repertoireGraphSchema,
  sanSchema,
  sideSchema,
  SIDES,
} from './schema';

const ok =
  (schema: { safeParse: (v: unknown) => { success: boolean } }) =>
  (value: unknown) =>
    schema.safeParse(value).success;

describe('variationIdSchema', () => {
  it.each(['c1', 'c12', 'c999'])('reads the variation id %s', (id) => {
    expect(variationIdSchema.parse(id)).toBe(id);
  });

  it('reads the ids nextVariationId makes', () => {
    expect(ok(variationIdSchema)(nextVariationId([{ id: 'c41' }]))).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['without the c', '12'],
    ['without a number', 'c'],
    ['with other text', 'c1x'],
    ['numbered 0', 'c0'],
    ['with a leading zero', 'c01'],
    ['too long', `c${'1'.repeat(20)}`],
    ['no string', 7],
  ])('refuses an id %s', (_, id) => {
    expect(ok(variationIdSchema)(id)).toBe(false);
  });
});

describe('request bounds of a move (position key, SAN, move key)', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

  it('reads a real position key, SAN and move key', () => {
    expect(positionKeySchema.parse(start)).toBe(start);
    expect(sanSchema.parse('exd8=Q+')).toBe('exd8=Q+');
    expect(moveKeySchema.parse(moveKey(start, 'e4'))).toBe(`${start}|e4`);
  });

  it.each([
    ['position key', positionKeySchema, 100],
    ['SAN', sanSchema, 10],
    ['move key', moveKeySchema, 120],
  ] as const)(
    'reads a %s up to %i characters, not one more',
    (_, schema, max) => {
      expect(ok(schema)('a'.repeat(max))).toBe(true);
      expect(ok(schema)('a'.repeat(max + 1))).toBe(false);
    },
  );

  it.each([positionKeySchema, sanSchema, moveKeySchema])(
    'refuses an empty string and a non-string',
    (schema) => {
      expect(ok(schema)('')).toBe(false);
      expect(ok(schema)(7)).toBe(false);
    },
  );
});

describe('repertoire schemas', () => {
  it('reads the two sides', () => {
    expect(SIDES).toEqual(['white', 'black']);
    const side: Side = sideSchema.parse('black');
    expect(side).toBe('black');
    expect(ok(sideSchema)('both')).toBe(false);
  });

  it.each([
    [{ kind: 'custom', name: 'Mano' }],
    [{ kind: 'eco', eco: 'B33' }],
    [{ kind: 'header', name: 'Sveshnikov' }],
    [{ kind: 'index', number: 1 }],
  ])('accepts the variation name source %j', (source) => {
    const parsed: VariationNameSource = variationNameSourceSchema.parse(source);
    expect(parsed).toEqual(source);
  });

  it.each([
    [{ kind: 'index', number: 0 }],
    [{ kind: 'index', number: 1.5 }],
    [{ kind: 'eco', name: 'B33' }],
    [{ kind: 'other', name: 'x' }],
  ])('refuses the variation name source %j', (source) => {
    expect(ok(variationNameSourceSchema)(source)).toBe(false);
  });

  it('reads an arrow and a circle on real squares in a mark colour', () => {
    const arrow = { from: 'e2', to: 'e4', color: 'G' };
    const parsed: Arrow = arrowSchema.parse(arrow);
    expect(parsed).toEqual(arrow);
    const circle: Circle = circleSchema.parse({ square: 'h8', color: 'B' });
    expect(circle).toEqual({
      square: 'h8',
      color: 'B',
    });
  });

  it.each([
    [{ from: 'i9', to: 'e4', color: 'G' }],
    [{ from: 'e2', to: 'e4', color: 'X' }],
    [{ from: 'e2x', to: 'e4', color: 'G' }],
    [{ from: 'e2', to: 'xe4', color: 'R' }],
  ])('refuses the arrow %j', (arrow) => {
    expect(ok(arrowSchema)(arrow)).toBe(false);
  });

  it('refuses a circle off the board', () => {
    expect(ok(circleSchema)({ square: 'a0', color: 'Y' })).toBe(false);
  });

  it('allows up to 64 arrows and 64 circles on a move', () => {
    const arrows = Array.from({ length: 64 }, () => ({
      from: 'a1',
      to: 'a2',
      color: 'G',
    }));
    const circles = Array.from({ length: 64 }, () => ({
      square: 'a1',
      color: 'R',
    }));
    expect(ok(marksInputSchema)({ arrows, circles })).toBe(true);
    expect(
      ok(marksInputSchema)({ arrows: [...arrows, arrows[0]], circles }),
    ).toBe(false);
    expect(
      ok(marksInputSchema)({ arrows, circles: [...circles, circles[0]] }),
    ).toBe(false);
  });
});

describe('repertoireGraphSchema', () => {
  const imported = importPgn(
    '[Event "A"]\n\n1. e4 {Main} $1 e5 2. Nf3 { [%cal Gg1f3] [%csl Re4] } *',
    'white',
  );
  if (!imported.ok) throw new Error(imported.refusal.reason);
  const g = imported.value.graph;
  const variation = g.variations[0];
  const move = g.moves[0];

  it('parses a graph importPgn made, stored as JSON', () => {
    expect(g.moves.some((m) => m.arrows.length > 0)).toBe(true);
    expect(g.moves.some((m) => m.nags.length > 0)).toBe(true);
    expect(repertoireGraphSchema.parse(JSON.parse(JSON.stringify(g)))).toEqual(
      g,
    );
  });

  it.each([
    ['a bad side', { ...g, side: 'red' }],
    [
      'a variation without a root',
      { ...g, variations: [{ ...variation, rootKey: '' }] },
    ],
    [
      'a variation without an id',
      { ...g, variations: [{ ...variation, id: '' }] },
    ],
    [
      'a variation with a bad name source',
      { ...g, variations: [{ ...variation, nameSource: { kind: 'x' } }] },
    ],
    ['a move without a from key', { ...g, moves: [{ ...move, from: '' }] }],
    ['a move without a to key', { ...g, moves: [{ ...move, to: '' }] }],
    ['a move without a SAN', { ...g, moves: [{ ...move, san: '' }] }],
    ['a move without a UCI', { ...g, moves: [{ ...move, uci: '' }] }],
    [
      'a move with a bad arrow',
      {
        ...g,
        moves: [{ ...move, arrows: [{ from: 'z9', to: 'e4', color: 'G' }] }],
      },
    ],
    [
      'a move with a bad circle',
      { ...g, moves: [{ ...move, circles: [{ square: 'e4', color: 'X' }] }] },
    ],
    [
      'a move with a numeric comment',
      { ...g, moves: [{ ...move, comment: 1 }] },
    ],
    ['a move with NAG 0', { ...g, moves: [{ ...move, nags: [0] }] }],
    ['a move with NAG 256', { ...g, moves: [{ ...move, nags: [256] }] }],
    [
      'a move with a fractional NAG',
      { ...g, moves: [{ ...move, nags: [1.5] }] },
    ],
    [
      'a move with an empty variation id',
      { ...g, moves: [{ ...move, variations: [''] }] },
    ],
    ['no moves list', { side: g.side, variations: g.variations }],
  ])('refuses %s', (_name, value) => {
    expect(ok(repertoireGraphSchema)(value)).toBe(false);
  });
});

describe('repertoireGraphSchema: a graph stored before NAGs (R-175)', () => {
  it('reads a move without NAGs as having none', () => {
    const r = importPgn('1. e4 e5 *', 'white');
    if (!r.ok) throw new Error(r.refusal.reason);
    const stored: unknown = JSON.parse(
      JSON.stringify(r.value.graph, (key, value: unknown) =>
        key === 'nags' ? undefined : value,
      ),
    );
    expect(JSON.stringify(stored)).not.toContain('nags');
    expect(repertoireGraphSchema.parse(stored)).toEqual(r.value.graph);
  });
});

describe('moveChangesSchema', () => {
  const link = { moveKey: 'k', variationId: 'c1' };
  const row = { added: [link], removed: [], commentsChanged: 2 };

  it('parses a stored row', () => {
    const parsed: MoveChanges = moveChangesSchema.parse(row);
    expect(parsed).toStrictEqual(row);
  });

  it('drops a stray annotated count beside commentsChanged', () => {
    expect(moveChangesSchema.parse({ ...row, annotated: 5 })).toStrictEqual(
      row,
    );
  });

  it.each([
    ['a negative count', { ...row, commentsChanged: -1 }],
    ['a fractional count', { ...row, commentsChanged: 1.5 }],
    ['the old name annotated', { added: [], removed: [link], annotated: 3 }],
    ['no count', { added: [], removed: [] }],
    [
      'a link without a move key',
      { ...row, added: [{ ...link, moveKey: '' }] },
    ],
    [
      'a link without a variation',
      { ...row, removed: [{ ...link, variationId: '' }] },
    ],
    ['no added list', { removed: [], commentsChanged: 0 }],
    ['null', null],
    ['an array', [row]],
    ['a string', 'row'],
  ])('refuses %s', (_name, value) => {
    expect(ok(moveChangesSchema)(value)).toBe(false);
  });
});
