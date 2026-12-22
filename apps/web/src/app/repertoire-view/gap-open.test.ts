import {
  gapLines,
  positionKey,
  type EditOp,
  type RepertoireGraph,
} from '@mychess/chess';
import { describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import type { Edit } from './builder-edit';
import { gapOpener } from './gap-open';
import {
  initialState,
  screenReducer,
  type ScreenAction,
  type ScreenState,
} from './screen-state';

const GRAPH = graphOf(LONDON);

/** After 1. d4: the London answers 1... d5 and 1... Nf6. */
const AFTER_D4 = positionKey(
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
);

/** The opener over `state`, with what it dispatched and saved. */
function opened(state: ScreenState = initialState(GRAPH, 4)) {
  const actions: ScreenAction[] = [];
  const edit = vi.fn<Edit>(() => Promise.resolve({ ok: true }));
  const open = gapOpener(
    state,
    (action) => {
      actions.push(action);
    },
    edit,
    gapLines(GRAPH),
  );
  const after = () => actions.reduce(screenReducer, state);
  return { open, actions, edit, after };
}

const sans = (state: ScreenState) => state.path.map((m) => m.san);

describe('gapOpener (R-323)', () => {
  it('opens the builder at the gap and adds the opponent move there', () => {
    const { open, edit, after } = opened();
    open({ fromKey: AFTER_D4, san: 'f5' });
    const state = after();
    expect(state).toMatchObject({
      view: 'variation',
      mode: 'build',
      variationId: 'c1',
    });
    expect(sans(state)).toEqual(['d4']);
    expect(edit).toHaveBeenCalledOnce();
    const [op, options] = edit.mock.calls[0] ?? [];
    expect(op).toEqual<EditOp>({
      kind: 'addMove',
      variationId: 'c1',
      from: AFTER_D4,
      san: 'f5',
    });
    // Once saved, the screen goes to the move added.
    const saved: RepertoireGraph = {
      ...GRAPH,
      moves: [
        ...GRAPH.moves,
        {
          from: AFTER_D4,
          to: positionKey(
            'rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
          ),
          san: 'f5',
          uci: 'f7f5',
          arrows: [],
          circles: [],
          comment: null,
          nags: [],
          variations: ['c1'],
        },
      ],
    };
    const placed = options?.place?.(saved);
    expect(placed?.path?.map((m) => m.san)).toEqual(['d4', 'f5']);
  });

  it('goes to the opponent move when the variation has it now, saving nothing', () => {
    const { open, edit, after } = opened();
    open({ fromKey: AFTER_D4, san: 'd5' });
    const state = after();
    expect(state.mode).toBe('build');
    expect(sans(state)).toEqual(['d4', 'd5']);
    expect(edit).not.toHaveBeenCalled();
  });

  it('only opens while an edit is saving', () => {
    const { open, edit, after } = opened({
      ...initialState(GRAPH, 4),
      saving: true,
    });
    open({ fromKey: AFTER_D4, san: 'f5' });
    expect(sans(after())).toEqual(['d4']);
    expect(edit).not.toHaveBeenCalled();
  });

  it('does nothing where no own line reaches the position any more', () => {
    const { open, actions, edit } = opened();
    // After 1. e4, which the London never reaches.
    const afterE4 = positionKey(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    );
    open({ fromKey: afterE4, san: 'e5' });
    expect(actions).toEqual([]);
    expect(edit).not.toHaveBeenCalled();
  });
});
