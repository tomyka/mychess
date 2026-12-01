import { todayAction, type NextLearn } from '@mychess/chess';

// Which of the hero card's four states Today shows (spec, "The hero card").
export type HeroState = 'due' | 'learn' | 'done' | 'empty';

/** The hero's state for each action the day's counts start (todayAction). */
const STATE_OF = { review: 'due', learn: 'learn' } as const;

/**
 * Empty without a trained repertoire; otherwise what the day starts, by
 * the rule a card's button follows: Review before Learn, else done.
 */
export function heroState({
  due,
  learn,
  cards,
}: {
  readonly due: number;
  /** The repertoire and variation the hero's Learn teaches (R-273), or null when none may be learned. */
  readonly learn: NextLearn | null;
  /** How many repertoires the player trains. */
  readonly cards: number;
}): HeroState {
  if (cards === 0) return 'empty';
  const action = todayAction(due, learn?.variationId ?? null);
  return action === null ? 'done' : STATE_OF[action.kind];
}
