import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { moveKey, type RepertoireGraph, type Side } from '../repertoire/graph';
import { variationOwnKeys } from './variation-learning';
import { newKeys } from './learn-outlook';
import { learnPlan, type LearnLine } from './learn-plan';
import type { TrainingRepertoire } from './scope';

function graph(pgn: string, side: Side = 'white'): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}
const rep = (
  id: string,
  g: RepertoireGraph,
  active = true,
): TrainingRepertoire => ({ id, graph: g, active });
const steps = (line: LearnLine | undefined) =>
  line?.steps.map((s) => `${s.kind}:${s.move.san}`);
const keyOf = (g: RepertoireGraph, san: string) => {
  const m = g.moves.find((x) => x.san === san);
  if (m === undefined) throw new Error(san);
  return moveKey(m.from, m.san);
};

// Two variations sharing 1. e4 e5 2. Nf3 Nc6 3. Bc4.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
);
const [one = '', two = ''] = italian.variations.map((c) => c.id);
const none = new Set<string>();

describe('learnPlan: forks (R-282)', () => {
  const branching = graph('1. e4 e5 2. Nf3 Nc6 (2... Nf6 3. Nxe5) 3. Bc4 *');
  const [only = ''] = branching.variations.map((c) => c.id);

  it('marks the steps whose position holds more than one move of the variation', () => {
    const [line] = learnPlan(rep('r', branching), none, only);
    expect(line?.steps.map((s) => `${s.move.san}:${String(s.fork)}`)).toEqual([
      'e4:false',
      'e5:false',
      'Nf3:false',
      'Nc6:true',
      'Bc4:false',
    ]);
  });
  it('marks no step of a line that never branches', () => {
    const [line] = learnPlan(rep('r', italian), none, one);
    expect(line?.steps.some((s) => s.fork)).toBe(false);
  });
});

describe('learnPlan: one variation, whole (R-269)', () => {
  it('tags each step of the variation line from its root', () => {
    const plan = learnPlan(rep('r', italian), none, one);
    expect(plan.map(steps)).toEqual([
      [
        'new:e4',
        'opponent:e5',
        'new:Nf3',
        'opponent:Nc6',
        'new:Bc4',
        'opponent:Bc5',
        'new:c3',
      ],
    ]);
    expect(plan[0]?.repertoireId).toBe('r');
    expect(plan[0]?.variationId).toBe(one);
    expect(plan[0]?.rootKey).toBe(italian.variations[0]?.rootKey);
  });

  it('gives each step its move key', () => {
    const [first] = learnPlan(rep('r', italian), none, one);
    expect(first?.steps.map((s) => s.key)).toEqual(
      first?.steps.map((s) => moveKey(s.move.from, s.move.san)),
    );
    expect(first?.steps[0]?.key).toBe(keyOf(italian, 'e4'));
  });

  it('plans only the variation named, its shared moves new when untracked', () => {
    const plan = learnPlan(rep('r', italian), none, two);
    expect(plan.map((l) => l.variationId)).toEqual([two]);
    expect(steps(plan[0])).toEqual([
      'new:e4',
      'opponent:e5',
      'new:Nf3',
      'opponent:Nc6',
      'new:Bc4',
      'opponent:Nf6',
      'new:d3',
    ]);
  });

  it('teaches every new move, with no daily cut', () => {
    const long = graph(
      '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 *',
    );
    const id = long.variations[0]?.id ?? '';
    expect(newKeys(learnPlan(rep('r', long), none, id))).toHaveLength(12);
  });

  it('treats a tracked key as known, and plans a key on two paths once', () => {
    const g = graph('1. e4 e5 (1... c5 2. Nf3) 2. Nc3 *');
    const id = g.variations[0]?.id ?? '';
    expect(learnPlan(rep('r', g), none, id).map(steps)).toEqual([
      ['new:e4', 'opponent:e5', 'new:Nc3'],
      ['known:e4', 'opponent:c5', 'new:Nf3'],
    ]);
    const tracked = new Set([keyOf(g, 'e4'), keyOf(g, 'Nc3')]);
    expect(learnPlan(rep('r', g), tracked, id).map(steps)).toEqual([
      ['known:e4', 'opponent:c5', 'new:Nf3'],
    ]);
  });

  it('starts a black line with the opponent move', () => {
    const sicilian = graph('1. e4 c5 2. Nf3 d6 *', 'black');
    const id = sicilian.variations[0]?.id ?? '';
    expect(steps(learnPlan(rep('s', sicilian), none, id)[0])).toEqual([
      'opponent:e4',
      'new:c5',
      'opponent:Nf3',
      'new:d6',
    ]);
  });

  it('plans nothing in a paused repertoire (R-46), nor for a variation it does not hold', () => {
    expect(learnPlan(rep('r', italian, false), none, one)).toEqual([]);
    expect(learnPlan(rep('r', italian), none, 'gone')).toEqual([]);
  });

  it('plans nothing once every move of the variation is tracked', () => {
    const tracked = new Set(variationOwnKeys(italian, one));
    expect(learnPlan(rep('r', italian), tracked, one)).toEqual([]);
  });

  // 1. Nf3 Nc6 2. e4 e5 reaches the Ruy Lopez position: 3. Bb5 is one key.
  const ruy = graph(
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *\n\n1. Nf3 Nc6 2. e4 e5 3. Bb5 Nf6 4. O-O *',
  );
  const ruyIds = ruy.variations.map((c) => c.id);
  const ruyKeys = [
    ...new Set(ruyIds.flatMap((id) => variationOwnKeys(ruy, id))),
  ];

  it('plans exactly the variation untracked moves, each once, for any tracked set', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          ...ruyIds.map((id) => [ruy, id] as const),
          [italian, one] as const,
          [italian, two] as const,
        ),
        fc.subarray([
          ...ruyKeys,
          ...new Set([
            ...variationOwnKeys(italian, one),
            ...variationOwnKeys(italian, two),
          ]),
        ]),
        ([g, variationId], keys) => {
          const tracked = new Set(keys);
          const plan = learnPlan(rep('r', g), tracked, variationId);
          const planned = newKeys(plan);
          expect(new Set(planned).size).toBe(planned.length);
          expect(new Set(planned)).toEqual(
            new Set(
              variationOwnKeys(g, variationId).filter((k) => !tracked.has(k)),
            ),
          );
          expect(plan.every((l) => l.variationId === variationId)).toBe(true);
          expect(plan.every((l) => l.steps.at(-1)?.kind === 'new')).toBe(true);
        },
      ),
    );
  });
});
