/**
 * Paces (R-301): named sets of the training numbers a player may pick
 * instead of typing each. A pace is a convenience over the settings, not a
 * gate: every number stays editable (R-2, R-70).
 */

export const PACE_IDS = ['gentle', 'steady', 'intensive', 'full'] as const;

export type PaceId = (typeof PACE_IDS)[number];

/** The stored pace: one of the four, or `custom` once a number was edited. */
export type PaceChoice = PaceId | 'custom';

/** The numbers a pace sets. */
export interface PaceSettings {
  /** The daily review budget (R-300). */
  readonly reviewBudget: number;
  /** A break is offered after this many Reviews in a session (R-303). */
  readonly breakEvery: number;
  /** New variations are held back above this many Reviews waiting (R-302); null is off. */
  readonly learningHold: number | null;
  /** New variations a day (R-269). */
  readonly variationsPerDay: number;
}

export const PACES: Readonly<Record<PaceId, PaceSettings>> = {
  gentle: {
    reviewBudget: 10,
    breakEvery: 5,
    learningHold: 20,
    variationsPerDay: 1,
  },
  steady: {
    reviewBudget: 20,
    breakEvery: 10,
    learningHold: 40,
    variationsPerDay: 1,
  },
  intensive: {
    reviewBudget: 40,
    breakEvery: 10,
    learningHold: 80,
    variationsPerDay: 2,
  },
  full: {
    reviewBudget: 80,
    breakEvery: 20,
    learningHold: null,
    variationsPerDay: 3,
  },
};

/** The pace a new account starts on (R-301). */
export const DEFAULT_PACE: PaceId = 'steady';

/** The numbers of `pace`. */
export const settingsOf = (pace: PaceId): PaceSettings => PACES[pace];

/** Whether `value` is one of the four paces. */
export const isPaceId = (value: string): value is PaceId =>
  PACE_IDS.some((id) => id === value);

/**
 * The pace whose numbers `settings` match exactly, or `custom` when none
 * does: editing any number leaves the paces (R-301).
 */
export function paceOf(settings: PaceSettings): PaceChoice {
  const found = PACE_IDS.find((id) => {
    const p = PACES[id];
    return (
      p.reviewBudget === settings.reviewBudget &&
      p.breakEvery === settings.breakEvery &&
      p.learningHold === settings.learningHold &&
      p.variationsPerDay === settings.variationsPerDay
    );
  });
  return found ?? 'custom';
}
