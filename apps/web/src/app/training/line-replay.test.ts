import { moveKey, type ReviewItemView } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, pathOf } from '../../../test/fixtures/repertoires';
import { REPLAY_STEP_MS, replayedOn, replayOf } from './line-replay';

const london = graphOf(LONDON);

/** The item asking the last of `sans`, new or chained after `reply`. */
function item(sans: readonly string[], chained = false): ReviewItemView {
  const moves = pathOf(london, sans);
  const last = moves.at(-1);
  if (last === undefined) throw new Error('an item asks a move');
  return {
    item: {
      key: moveKey(last.from, last.san),
      repertoireId: 'london',
      fromKey: last.from,
      san: last.san,
    },
    line: { variationId: 'v', rootKey: moves[0]?.from ?? '', moves },
    reply: chained ? (moves.at(-2) ?? null) : null,
    repeat: false,
  };
}

describe('the line replayed on a new Review item (R-308)', () => {
  it('steps about 0.3 s a move', () => {
    expect(REPLAY_STEP_MS).toBe(300);
  });

  it('starts from the root, no move on the board, when moves lead to the asked one', () => {
    expect(replayOf(item(['d4', 'd5', 'Bf4']))).toBe(0);
    expect(replayOf(item(['d4', 'd5']))).toBe(0);
  });

  it('has nothing to replay for a move asked at the root', () => {
    expect(replayOf(item(['d4']))).toBeNull();
  });

  it('has none for a chained item: the opponent’s reply slides in as before', () => {
    expect(replayOf(item(['d4', 'd5', 'Bf4'], true))).toBeNull();
  });

  it('has none once no item is asked', () => {
    expect(replayOf(null)).toBeNull();
  });

  it('plays one move at a time and ends at the asked position', () => {
    const view = item(['d4', 'd5', 'Bf4', 'Nf6', 'e3']);
    const seen: (number | null)[] = [];
    for (let r = replayOf(view); r !== null; r = replayedOn(r, view))
      seen.push(r);
    // Four moves lead to e3: the root, then each of the first three; the
    // fourth brings the asked position, where the replay ends.
    expect(seen).toEqual([0, 1, 2, 3]);
    expect(replayedOn(3, view)).toBeNull();
  });

  it('stays ended once ended', () => {
    expect(replayedOn(null, item(['d4', 'd5', 'Bf4']))).toBeNull();
  });
});
