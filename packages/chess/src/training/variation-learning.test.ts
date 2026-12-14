/**
 * Variation learning (R-269, R-270, R-271): one variation of a repertoire in
 * progress at a time, a start uses a variation of the day's limit, a
 * transposition never starts or locks a variation, and coach edits complete a
 * variation but never reopen one. A training day reads these through
 * `variationStates`, so the rules are asserted there.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph, Side } from '../repertoire/graph';
import {
  VARIATION_REFUSALS,
  variationOpenedBy,
  variationOpeningKeys,
  variationOwnKeys,
  variationStates,
  completedOpenVariations,
  isVariationComplete,
  type VariationFacts,
} from './variation-learning';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Variation 1 and variation 2 share 1. e4 e5 2. Nf3 Nc6 3. Bc4.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [first = '', second = ''] = italian.variations.map((c) => c.id);
const R = 'rep-1';
const none = new Set<string>();

/** The Italian on a day: nothing tracked, nothing open, one start left. */
const day = (over: Partial<VariationFacts> = {}) =>
  variationStates({
    graph: italian,
    repertoireId: R,
    tracked: none,
    open: new Map<string, string>(),
    startsLeft: 1,
    ...over,
  });

/** Every own move of every variation of `g`, each once. */
const allKeys = (g: RepertoireGraph): string[] => [
  ...new Set(g.variations.flatMap((c) => variationOwnKeys(g, c.id))),
];

/** The variation's own moves not in `tracked`, in line order. */
const untracked = (
  g: RepertoireGraph,
  variationId: string,
  tracked: ReadonlySet<string>,
): string[] =>
  variationOwnKeys(g, variationId).filter((key) => !tracked.has(key));

/** The variations a day continues: the one in progress, if any. */
const continuing = (variations: ReturnType<typeof variationStates>): string[] =>
  [...variations.states]
    .filter(([, s]) => s.ok && s.value.kind === 'continue')
    .map(([id]) => id);

/** The variations a day may learn now. */
const learnable = (variations: ReturnType<typeof variationStates>): string[] =>
  [...variations.states].filter(([, s]) => s.ok).map(([id]) => id);

describe('isVariationComplete', () => {
  it('is false while the variation has an untracked own move', () => {
    const allButLast = new Set(variationOwnKeys(italian, first).slice(0, 3));
    expect(isVariationComplete(italian, first, none)).toBe(false);
    expect(isVariationComplete(italian, first, allButLast)).toBe(false);
  });

  it('is true once every own move is tracked, through any variation', () => {
    const all = new Set(allKeys(italian));
    expect(isVariationComplete(italian, first, all)).toBe(true);
    expect(isVariationComplete(italian, second, all)).toBe(true);
  });

  it('is true for a variation the graph does not hold', () => {
    expect(isVariationComplete(italian, 'gone', none)).toBe(true);
  });
});

describe('variationStates: the variation in progress (R-270, R-271)', () => {
  it('continues the open variation while it has untracked moves', () => {
    const variations = day({ open: new Map([[R, first]]) });
    expect(continuing(variations)).toEqual([first]);
    expect(variations.toLearn).toBe(first);
  });

  it('holds none once the open variation has nothing untracked (R-271)', () => {
    const all = new Set(variationOwnKeys(italian, first));
    const variations = day({ open: new Map([[R, first]]), tracked: all });
    expect(continuing(variations)).toEqual([]);
    expect(variations.states.get(second)).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
  });

  it('holds none when the open variation no longer exists', () => {
    const variations = day({ open: new Map([[R, 'gone']]) });
    expect(continuing(variations)).toEqual([]);
    expect(learnable(variations)).toEqual([first, second]);
  });

  it('reads only the open variation of its own repertoire', () => {
    const variations = day({ open: new Map([['rep-2', first]]) });
    expect(continuing(variations)).toEqual([]);
    expect(learnable(variations)).toEqual([first, second]);
  });

  it('holds none without an open variation, whatever is tracked (transposition)', () => {
    const shared = new Set(variationOwnKeys(italian, second).slice(0, 3));
    const variations = day({ tracked: shared });
    expect(continuing(variations)).toEqual([]);
    expect(learnable(variations)).toEqual([first, second]);
  });
});

describe('variationStates: whether each variation may be learned', () => {
  it('starts a variation when nothing is in progress and starts are left', () => {
    expect(day().states.get(first)).toEqual({
      ok: true,
      value: { kind: 'start', count: 4 },
    });
  });

  it('counts only the variation untracked moves', () => {
    const shared = new Set(variationOwnKeys(italian, first));
    expect(day({ tracked: shared }).states.get(second)).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
  });

  it('continues the variation in progress even with no starts left', () => {
    const open = new Map([[R, first]]);
    expect(day({ open, startsLeft: 0 }).states.get(first)).toEqual({
      ok: true,
      value: { kind: 'continue', count: 4 },
    });
  });

  it('refuses another variation while one is in progress (R-270)', () => {
    const open = new Map([[R, first]]);
    expect(day({ open }).states.get(second)).toEqual({
      ok: false,
      refusal: { reason: VARIATION_REFUSALS.inProgress, variationId: first },
    });
  });

  it('refuses a start once the day has no starts left (R-269)', () => {
    expect(day({ startsLeft: 0 }).states.get(first)).toEqual({
      ok: false,
      refusal: { reason: VARIATION_REFUSALS.noneLeftToday },
    });
  });

  it('starts with exactly one start left', () => {
    expect(day({ startsLeft: 1 }).states.get(first)?.ok).toBe(true);
    expect(day({ startsLeft: -1 }).states.get(first)?.ok).toBe(false);
  });

  it('refuses a variation with nothing new before anything else', () => {
    const all = new Set(variationOwnKeys(italian, first));
    const open = new Map([[R, second]]);
    expect(
      day({ tracked: all, open, startsLeft: 0 }).states.get(first),
    ).toEqual({
      ok: false,
      refusal: { reason: VARIATION_REFUSALS.nothingNew },
    });
  });

  it('holds a state for each variation in variation order, none for others', () => {
    const { states } = day();
    expect([...states.keys()]).toEqual([first, second]);
    expect(states.get('gone')).toBeUndefined();
  });

  it('never lets two variations be learnable while one is in progress', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 5 }),
        (openFirst, startsLeft) => {
          const open = new Map([[R, openFirst ? first : second]]);
          expect(learnable(day({ open, startsLeft }))).toHaveLength(1);
        },
      ),
    );
  });

  it('holds no variation for a graph without variations', () => {
    const empty: RepertoireGraph = { side: 'white', variations: [], moves: [] };
    const states = day({ graph: empty, open: new Map([[R, 'gone']]) });
    expect(states.states).toEqual(new Map());
    expect(states.toLearn).toBeNull();
    expect(states.weight('gone')).toBe(0);
  });
});

describe('variationStates: real games choose the variation (R-315)', () => {
  // The second variation's own position after 3... Nf6 came up in games.
  const [nf6Key = ''] = untracked(italian, second, none).slice(-1);
  const nf6Position = nf6Key.split('|')[0] ?? '';
  const games = {
    mistakes: new Map<string, number>(),
    frequency: new Map([[nf6Position, 2]]),
  };

  it('learns the variation whose positions come up most first', () => {
    expect(day({ priority: games }).toLearn).toBe(second);
    expect(day({ priority: games }).weight(second)).toBeGreaterThan(
      day({ priority: games }).weight(first),
    );
  });

  it('raises a variation with a mistake on a move not yet learned', () => {
    const [ownFirst = ''] = untracked(italian, first, none).slice(-1);
    const mistakes = { ...games, mistakes: new Map([[ownFirst, 5]]) };
    expect(day({ priority: mistakes }).toLearn).toBe(first);
  });

  it('keeps the variation in progress, and variation order among equals', () => {
    expect(day({ priority: games, open: new Map([[R, first]]) }).toLearn).toBe(
      first,
    );
    const equal = { mistakes: new Map(), frequency: new Map() };
    expect(day({ priority: equal }).toLearn).toBe(first);
  });
});

describe('variationStates: the variation to learn (R-273)', () => {
  it('is the variation in progress first', () => {
    expect(day({ open: new Map([[R, second]]) }).toLearn).toBe(second);
  });

  it('is the first variation in order with untracked moves otherwise', () => {
    const done = new Set(variationOwnKeys(italian, first));
    expect(day().toLearn).toBe(first);
    expect(day({ tracked: done }).toLearn).toBe(second);
  });

  it('is none when every variation is tracked', () => {
    expect(day({ tracked: new Set(allKeys(italian)) }).toLearn).toBeNull();
  });
});

// Three variations: the Ruy Lopez, a Ruy Lopez reached by 1. Nf3 (3. Bb5 is
// the same move from the same position, a transposition) and the Scotch.
const ruy = graph(
  [
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *',
    '1. Nf3 Nc6 2. e4 e5 3. Bb5 Nf6 4. O-O *',
    '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 *',
  ].join('\n\n'),
  'white',
);
const ruyIds = ruy.variations.map((c) => c.id);
const ruyKeys = allKeys(ruy);
const openVariation = fc.constantFrom<string | null>(null, 'gone', ...ruyIds);
const openOf = (variationId: string | null): Map<string, string> =>
  new Map(variationId === null ? [] : [[R, variationId]]);
const ruyDay = (over: Partial<VariationFacts> = {}) =>
  day({ graph: ruy, ...over });

describe('variation learning properties', () => {
  it('holds at most one variation in progress per repertoire (R-270)', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openVariation,
        fc.integer({ min: 0, max: 3 }),
        (keys, variationId, startsLeft) => {
          const tracked = new Set(keys);
          const variations = ruyDay({
            tracked,
            open: openOf(variationId),
            startsLeft,
          });
          const current = continuing(variations);
          const inOpen =
            variationId !== null &&
            ruyIds.includes(variationId) &&
            !isVariationComplete(ruy, variationId, tracked);
          expect(current).toEqual(inOpen ? [variationId] : []);
          expect(!inOpen || learnable(variations).length === 1).toBe(true);
        },
      ),
    );
  });

  it('never starts more variations in a day than its limit (R-269)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.array(
          fc.record({
            variation: fc.constantFrom(...ruyIds),
            moves: fc.integer({ min: 0, max: 4 }),
          }),
          { maxLength: 12 },
        ),
        (limit, attempts) => {
          const tracked = new Set<string>();
          const open = new Map<string, string>();
          let starts = 0;
          for (const { variation, moves } of attempts) {
            const state = ruyDay({
              tracked,
              open,
              startsLeft: limit - starts,
            }).states.get(variation);
            if (state?.ok !== true) continue;
            if (state.value.kind === 'start') {
              starts += 1;
              open.set(R, variation);
            }
            for (const key of untracked(ruy, variation, tracked).slice(
              0,
              moves,
            ))
              tracked.add(key);
          }
          expect(starts).toBeLessThanOrEqual(limit);
        },
      ),
    );
  });

  it('never starts or locks a variation through a transposition (R-270)', () => {
    fc.assert(
      fc.property(fc.subarray(ruyKeys), (keys) => {
        const tracked = new Set(keys);
        const { states } = ruyDay({ tracked });
        for (const id of ruyIds) {
          const state = states.get(id);
          const fresh = untracked(ruy, id, tracked).length > 0;
          const kind = state?.ok === true ? state.value.kind : 'refused';
          expect(kind).toBe(fresh ? 'start' : 'refused');
        }
      }),
    );
  });

  it('lets a transposed move complete the open variation (R-270)', () => {
    const [ruyLopez = '', byNf3 = ''] = ruyIds;
    const ownByNf3 = variationOwnKeys(ruy, byNf3);
    const viaRuy = new Set(variationOwnKeys(ruy, ruyLopez));
    const rest = ownByNf3.filter((key) => !viaRuy.has(key));
    expect(rest.length).toBeLessThan(ownByNf3.length);
    const tracked = new Set([...viaRuy, ...rest]);
    const variations = ruyDay({ open: openOf(byNf3), tracked });
    expect(continuing(variations)).toEqual([]);
    expect(variations.states.get(byNf3)).toEqual({
      ok: false,
      refusal: { reason: VARIATION_REFUSALS.nothingNew },
    });
  });
});

// A coach edit: variation 1 gains (or loses) the sideline 3... d6 4. d4 (a
// position has one own answer, so an edit adds an opponent move and its answer).
const narrow = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const wide = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... d6 4. d4) 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [edited = '', other = ''] = narrow.variations.map((c) => c.id);

describe('coach edits (R-271)', () => {
  it('adding moves to a completed variation leaves it complete', () => {
    fc.assert(
      fc.property(
        fc.subarray(allKeys(wide)),
        fc.constantFrom<string | null>(null, other),
        fc.integer({ min: 0, max: 3 }),
        (extra, openId, startsLeft) => {
          const tracked = new Set([
            ...variationOwnKeys(narrow, edited),
            ...extra,
          ]);
          const variations = day({
            graph: wide,
            tracked,
            open: openOf(openId),
            startsLeft,
          });
          expect(continuing(variations)).not.toContain(edited);
          const state = variations.states.get(edited);
          expect(state?.ok === true && state.value.kind === 'continue').toBe(
            false,
          );
        },
      ),
    );
  });

  it('a completed variation with new moves starts again with a variation of the day', () => {
    const tracked = new Set(variationOwnKeys(narrow, edited));
    const learn = (startsLeft: number) =>
      day({ graph: wide, tracked, startsLeft }).states.get(edited);
    expect(learn(1)).toEqual({ ok: true, value: { kind: 'start', count: 1 } });
    expect(learn(0)).toEqual({
      ok: false,
      refusal: { reason: VARIATION_REFUSALS.noneLeftToday },
    });
  });

  it('removing the last untracked moves completes the variation', () => {
    fc.assert(
      fc.property(fc.subarray(allKeys(narrow)), (extra) => {
        const tracked = new Set([
          ...variationOwnKeys(narrow, edited),
          ...extra,
        ]);
        const open = openOf(edited);
        expect(continuing(day({ graph: wide, open, tracked }))).toEqual([
          edited,
        ]);
        const after = day({ graph: narrow, open, tracked });
        expect(continuing(after)).toEqual([]);
        const fresh = untracked(narrow, other, tracked).length > 0;
        expect(after.states.get(other)?.ok).toBe(fresh);
      }),
    );
  });
});

describe('variationOwnKeys', () => {
  it("is the variation's own moves, each once, in line order", () => {
    const own = variationOwnKeys(italian, first);
    expect(own).toHaveLength(4);
    expect(new Set(own).size).toBe(4);
    expect(variationOwnKeys(italian, second).slice(0, 3)).toEqual(
      own.slice(0, 3),
    );
  });

  it('is empty for a variation the graph does not hold', () => {
    expect(variationOwnKeys(italian, 'gone')).toEqual([]);
  });
});

describe('variationOpenedBy: what a learned move opens and closes (R-270)', () => {
  const [e4 = '', , , c3 = ''] = variationOwnKeys(italian, first);
  const d3 = variationOwnKeys(italian, second).at(-1) ?? '';
  const NOTHING = { start: null, close: null };
  const learned = (
    over: Partial<Parameters<typeof variationOpenedBy>[0]> = {},
  ) =>
    variationOpenedBy({
      graph: italian,
      repertoireId: R,
      open: new Map(),
      tracked: new Set([e4]),
      variationId: first,
      moveKey: e4,
      ...over,
    });

  it('opens its variation when nothing is open', () => {
    expect(learned()).toEqual({ start: first, close: null });
  });

  it('opens nothing when its variation is already open', () => {
    expect(learned({ open: openOf(first) })).toEqual(NOTHING);
  });

  it('opens nothing for a variation that does not hold the move', () => {
    expect(learned({ variationId: second, moveKey: c3 })).toEqual(NOTHING);
    expect(learned({ variationId: 'gone' })).toEqual(NOTHING);
  });

  it('opens nothing while another variation of the repertoire is in progress', () => {
    const open = openOf(first);
    const tracked = new Set([e4, d3]);
    expect(
      learned({ open, variationId: second, moveKey: d3, tracked }),
    ).toEqual(NOTHING);
  });

  it('closes a complete open variation and opens its own', () => {
    const open = openOf(first);
    const tracked = new Set([...variationOwnKeys(italian, first), d3]);
    expect(
      learned({ open, variationId: second, moveKey: d3, tracked }),
    ).toEqual({
      start: second,
      close: first,
    });
  });

  it("ignores another repertoire's open variation", () => {
    expect(learned({ open: new Map([['rep-2', second]]) })).toEqual({
      start: first,
      close: null,
    });
  });

  it('agrees with variationStates on whether the open variation is in progress', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        fc.constantFrom('gone', ...ruyIds),
        fc.constantFrom(...ruyIds),
        (keys, openId, variationId) => {
          fc.pre(openId !== variationId);
          const moveKey = variationOwnKeys(ruy, variationId)[0] ?? '';
          const tracked = new Set([...keys, moveKey]);
          const open = openOf(openId);
          const opening = variationOpenedBy({
            graph: ruy,
            repertoireId: R,
            open,
            tracked,
            variationId,
            moveKey,
          });
          const locked = continuing(ruyDay({ open, tracked })).length > 0;
          expect(opening).toEqual(
            locked ? NOTHING : { start: variationId, close: openId },
          );
        },
      ),
    );
  });
});

describe('variationOpeningKeys: the tracked keys variationOpenedBy reads', () => {
  it('is none when nothing of the repertoire is open', () => {
    expect(variationOpeningKeys(italian, R, new Map(), first)).toEqual([]);
    const elsewhere = new Map([['rep-2', second]]);
    expect(variationOpeningKeys(italian, R, elsewhere, first)).toEqual([]);
  });

  it("is none when the move's own variation is the open one", () => {
    expect(variationOpeningKeys(italian, R, openOf(first), first)).toEqual([]);
  });

  it("is the open variation's own keys when another variation is open", () => {
    expect(variationOpeningKeys(italian, R, openOf(first), second)).toEqual(
      variationOwnKeys(italian, first),
    );
  });

  it('is enough: variationOpenedBy answers the same from those keys alone', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openVariation,
        fc.constantFrom(...ruyIds),
        fc.constantFrom(...ruyKeys),
        (keys, openId, variationId, moveKey) => {
          const tracked = new Set([...keys, moveKey]);
          const open = openOf(openId);
          const needed = new Set(
            variationOpeningKeys(ruy, R, open, variationId).filter((k) =>
              tracked.has(k),
            ),
          );
          const base = {
            graph: ruy,
            repertoireId: R,
            open,
            variationId,
            moveKey,
          };
          expect(variationOpenedBy({ ...base, tracked: needed })).toEqual(
            variationOpenedBy({ ...base, tracked }),
          );
        },
      ),
    );
  });
});

describe('completedOpenVariations: open variations tracking completed (R-270, R-271)', () => {
  const graphs = new Map([
    [R, italian],
    ['rep-2', ruy],
  ]);
  const graphOf = (id: string) => graphs.get(id);

  it('names each repertoire whose open variation has no untracked move', () => {
    const tracked = new Set(variationOwnKeys(italian, first));
    const open = new Map([
      [R, first],
      ['rep-2', ruyIds[0] ?? ''],
    ]);
    expect(completedOpenVariations(open, graphOf, tracked)).toEqual([R]);
  });

  it('names a repertoire whose open variation the graph no longer holds', () => {
    expect(completedOpenVariations(openOf('gone'), graphOf, none)).toEqual([R]);
  });

  it('leaves a repertoire whose graph is unknown', () => {
    const open = new Map([['rep-3', first]]);
    expect(completedOpenVariations(open, graphOf, none)).toEqual([]);
  });

  it('names exactly the open variations variationStates no longer continues', () => {
    fc.assert(
      fc.property(fc.subarray(ruyKeys), openVariation, (keys, variationId) => {
        const tracked = new Set(keys);
        const open = openOf(variationId);
        const done = completedOpenVariations(open, () => ruy, tracked);
        const closes =
          variationId !== null &&
          continuing(ruyDay({ open, tracked })).length === 0;
        expect(done).toEqual(closes ? [R] : []);
      }),
    );
  });
});
