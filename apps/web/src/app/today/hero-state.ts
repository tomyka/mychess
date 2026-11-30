import { todayAction } from '@mychess/chess';

// Which of the hero card's four states Today shows (spec, "The hero card").
export type HeroState = 'due' | 'learn' | 'done' | 'empty';

/** The hero's state for each action the day's counts start (todayAction). */
const STATE_OF = { review: 'due', learn: 'learn' } as const;

/**
 * Empty without a trained repertoire; otherwise what the day's counts
 * start, by the rule a card's button follows: Review before Learn, else
 * done.
 */
export function heroState({
  due,
  toLearn,
  cards,
}: {
  readonly due: number;
  readonly toLearn: number;
  /** How many repertoires the player trains. */
  readonly cards: number;
}): HeroState {
  if (cards === 0) return 'empty';
  const action = todayAction(due, toLearn);
  return action === null ? 'done' : STATE_OF[action.kind];
}
