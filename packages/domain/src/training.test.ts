import {
  DEFAULT_VARIATIONS_PER_DAY,
  PACE_IDS,
  QUEUE_LIMITS,
  settingsOf,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAINING_SETTINGS,
  RESULT_MAX_AGE_MS,
  SECONDS_PER_REVIEW,
  TRAINING_ISSUES,
  TRAINING_REFUSALS,
  acceptResult,
  canRecord,
  clampAnsweredAt,
  estimatedMinutes,
  learnOrder,
  paceOfSettings,
  parseTrainingSettings,
  repertoireVariationsPerDaySchema,
  trainingSettingsSchema,
  type StoredFacts,
  type TrainingEntry,
  type TrainingSettingsInput,
} from './training';

const issuesOf = (input: unknown): string[] => {
  const parsed = trainingSettingsSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
};

describe('trainingSettingsSchema', () => {
  const learnArrows = true;
  const base = {
    reviewBudget: 20,
    breakEvery: 10,
    learningHold: 40,
    variationsPerDay: 1,
    learnArrows,
  };

  it.each([5, 50])('accepts a break every %d Reviews (R-303)', (breakEvery) => {
    expect(
      trainingSettingsSchema.parse({ ...base, breakEvery }).breakEvery,
    ).toBe(breakEvery);
  });

  it.each([4, 51, 10.5])('refuses a break every %d Reviews', (breakEvery) => {
    expect(issuesOf({ ...base, breakEvery })).toEqual([
      'training.settings.breakEvery',
    ]);
  });

  it.each([10, 500, null])('accepts a learning hold of %j (R-302)', (hold) => {
    expect(
      trainingSettingsSchema.parse({ ...base, learningHold: hold })
        .learningHold,
    ).toBe(hold);
  });

  it.each([9, 501, 20.5])('refuses a learning hold of %d', (hold) => {
    expect(issuesOf({ ...base, learningHold: hold })).toEqual([
      'training.settings.learningHold',
    ]);
  });

  it.each([10, 100])(
    'accepts a review budget of %d (R-62, R-146)',
    (reviewBudget) => {
      expect(
        trainingSettingsSchema.parse({ ...base, reviewBudget }).reviewBudget,
      ).toBe(reviewBudget);
    },
  );

  it.each([9, 101, 20.5])(
    'refuses a review budget of %d (R-146)',
    (reviewBudget) => {
      expect(issuesOf({ ...base, reviewBudget })).toEqual([
        'training.settings.reviewBudget',
      ]);
    },
  );

  it.each([0, 5, '0', '5'])(
    'accepts %j variations a day (R-269)',
    (variationsPerDay) => {
      expect(
        trainingSettingsSchema.parse({
          ...base,
          variationsPerDay,
        }).variationsPerDay,
      ).toBe(Number(variationsPerDay));
    },
  );

  it.each([-1, 6, 1.5, '-1', '6', '1.5'])(
    'refuses %j variations a day',
    (variationsPerDay) => {
      expect(issuesOf({ ...base, variationsPerDay })).toEqual([
        'training.settings.variationsPerDay',
      ]);
    },
  );

  it('refuses a value that is not a number with its key', () => {
    expect(
      issuesOf({
        ...base,
        reviewBudget: 'many',
        variationsPerDay: 'some',
      }),
    ).toEqual([
      'training.settings.reviewBudget',
      'training.settings.variationsPerDay',
    ]);
  });

  it('coerces the strings a form posts', () => {
    expect(
      trainingSettingsSchema.parse({
        ...base,
        reviewBudget: '20',
        breakEvery: '10',
        learningHold: '40',
        variationsPerDay: '3',
      }),
    ).toEqual({ ...base, variationsPerDay: 3 });
  });

  it.each([true, false])('takes arrows %s (R-205)', (arrows) => {
    expect(
      trainingSettingsSchema.parse({ ...base, learnArrows: arrows })
        .learnArrows,
    ).toBe(arrows);
  });

  it.each(['on', 'false', 1, undefined])(
    'refuses arrows given as %s',
    (arrows) => {
      expect(issuesOf({ ...base, learnArrows: arrows })).toEqual([
        'training.settings.learnArrows',
      ]);
    },
  );

  it('defaults to the Steady pace and arrows on, within the limits', () => {
    expect(DEFAULT_TRAINING_SETTINGS).toEqual({
      reviewBudget: 20,
      breakEvery: 10,
      learningHold: 40,
      variationsPerDay: 1,
      learnArrows: true,
    });
    expect(trainingSettingsSchema.parse(DEFAULT_TRAINING_SETTINGS)).toEqual(
      DEFAULT_TRAINING_SETTINGS,
    );
  });

  it("takes its limits' defaults from the chess queue and the Allowance", () => {
    expect(DEFAULT_TRAINING_SETTINGS).toEqual({
      reviewBudget: QUEUE_LIMITS.reviews,
      breakEvery: 10,
      learningHold: 40,
      variationsPerDay: DEFAULT_VARIATIONS_PER_DAY,
      learnArrows: true,
    });
  });

  it('names each issue by its catalogue key', () => {
    expect(TRAINING_ISSUES).toStrictEqual({
      reviewBudget: 'training.settings.reviewBudget',
      breakEvery: 'training.settings.breakEvery',
      learningHold: 'training.settings.learningHold',
      variationsPerDay: 'training.settings.variationsPerDay',
      repertoireVariationsPerDay:
        'training.settings.repertoireVariationsPerDay',
      learnArrows: 'training.settings.learnArrows',
    });
  });
});

describe('SECONDS_PER_REVIEW and estimatedMinutes', () => {
  it('estimates eight seconds per due move', () => {
    expect(SECONDS_PER_REVIEW).toBe(8);
  });

  it.each([
    [0, 0],
    [1, 1],
    [7, 1],
    [8, 2],
    [15, 2],
    [16, 3],
  ])('takes %i due moves as %i minutes, rounded up', (due, minutes) => {
    expect(estimatedMinutes(due)).toBe(minutes);
  });
});

describe('TRAINING_REFUSALS', () => {
  it('names each refusal by its catalogue key or wire code', () => {
    expect(TRAINING_REFUSALS).toStrictEqual({
      notHeld: 'training.notHeld',
      paused: 'training.paused',
      notTracked: 'training.notTracked',
      badBatch: 'training.badBatch',
    });
  });
});

describe('canRecord', () => {
  it('refuses a repertoire the player does not train now', () => {
    expect(canRecord('pass', { repertoire: undefined })).toEqual({
      ok: false,
      refusal: { reason: 'training.notHeld' },
    });
  });

  it('refuses a repertoire that does not hold the move', () => {
    expect(
      canRecord('pass', { repertoire: { paused: false, holds: false } }),
    ).toEqual({ ok: false, refusal: { reason: 'training.notHeld' } });
  });

  it('refuses learning a move of a paused repertoire', () => {
    expect(
      canRecord('tracked', { repertoire: { paused: true, holds: true } }),
    ).toEqual({ ok: false, refusal: { reason: 'training.paused' } });
  });

  it.each(['pass', 'lapse', 'hint'] as const)(
    'records a %s on a paused repertoire: the answer was given',
    (kind) => {
      expect(
        canRecord(kind, { repertoire: { paused: true, holds: true } }),
      ).toEqual({ ok: true, value: undefined });
    },
  );

  it('records learning a move of a repertoire not paused', () => {
    expect(
      canRecord('tracked', { repertoire: { paused: false, holds: true } }),
    ).toEqual({ ok: true, value: undefined });
  });
});

describe('acceptResult', () => {
  const now = new Date('2026-10-23T12:00:00Z');
  const at = now;
  const row = (lastReview: string | null): StoredFacts => ({
    exists: true,
    lastReview: lastReview === null ? null : new Date(lastReview),
  });
  const accepted = (verdict: 'apply' | 'stale', when: Date = at) => ({
    ok: true,
    value: { verdict, at: when },
  });

  it('keeps a result window of seven days', () => {
    expect(RESULT_MAX_AGE_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('applies a tracked move that has no review yet', () => {
    expect(acceptResult('tracked', at, { exists: false }, now)).toEqual(
      accepted('apply'),
    );
  });

  it('keeps a tracked move that already has a review as stale', () => {
    expect(
      acceptResult('tracked', at, row('2026-10-01T00:00:00Z'), now),
    ).toEqual(accepted('stale'));
  });

  it.each(['pass', 'lapse', 'hint'] as const)(
    'refuses a %s for a move not tracked',
    (kind) => {
      expect(acceptResult(kind, at, { exists: false }, now)).toEqual({
        ok: false,
        refusal: { reason: 'training.notTracked' },
      });
    },
  );

  it('keeps a result earlier than the last review as stale', () => {
    expect(
      acceptResult('lapse', at, row('2026-10-23T12:00:00.001Z'), now),
    ).toEqual(accepted('stale'));
  });

  it.each(['2026-10-23T12:00:00Z', '2026-10-23T11:59:59.999Z'])(
    'applies a result at or after the last review (%s)',
    (lastReview) => {
      expect(acceptResult('pass', at, row(lastReview), now)).toEqual(
        accepted('apply'),
      );
    },
  );

  it('applies a graded result for a review with no last graded time', () => {
    expect(
      acceptResult('hint', new Date('2026-10-01T00:00:00Z'), row(null), now),
    ).toEqual(accepted('apply', new Date('2026-10-16T12:00:00Z')));
  });

  it('clamps a time in the future to now', () => {
    expect(
      acceptResult(
        'tracked',
        new Date('2026-10-23T12:00:01Z'),
        {
          exists: false,
        },
        now,
      ),
    ).toEqual(accepted('apply', now));
  });

  it('clamps a time thirty days back to seven days back', () => {
    expect(
      acceptResult(
        'tracked',
        new Date('2026-09-23T12:00:00Z'),
        {
          exists: false,
        },
        now,
      ),
    ).toEqual(accepted('apply', new Date('2026-10-16T12:00:00Z')));
  });

  it.each([
    '2026-10-16T12:00:00Z',
    '2026-10-20T08:30:00Z',
    '2026-10-23T12:00:00Z',
  ])('keeps %s, inside the window', (when) => {
    expect(
      acceptResult('tracked', new Date(when), { exists: false }, now),
    ).toEqual(accepted('apply', new Date(when)));
  });

  it('judges staleness on the clamped time, not the time sent', () => {
    // Sent after the last review, but clamped to now, which is before it.
    expect(
      acceptResult(
        'pass',
        new Date('2026-10-23T13:00:00Z'),
        row('2026-10-23T12:30:00Z'),
        now,
      ),
    ).toEqual(accepted('stale', now));
    // Sent before the last review, but clamped up to it.
    expect(
      acceptResult(
        'pass',
        new Date('2026-09-01T00:00:00Z'),
        row('2026-10-16T12:00:00Z'),
        now,
      ),
    ).toEqual(accepted('apply', new Date('2026-10-16T12:00:00Z')));
  });
});

describe('clampAnsweredAt', () => {
  const now = new Date('2026-10-23T12:00:00Z');

  it.each([
    ['2026-10-23T12:00:01Z', '2026-10-23T12:00:00Z'],
    ['2026-09-23T12:00:00Z', '2026-10-16T12:00:00Z'],
    ['2026-10-16T12:00:00Z', '2026-10-16T12:00:00Z'],
    ['2026-10-20T08:30:00Z', '2026-10-20T08:30:00Z'],
  ])('places %s at %s, inside [now - 7 days, now]', (sent, placed) => {
    expect(clampAnsweredAt(new Date(sent), now)).toEqual(new Date(placed));
  });
});

describe('learnOrder', () => {
  interface Named extends TrainingEntry {
    readonly name: string;
  }
  const own = (position: number): Named => ({
    kind: 'own',
    deadline: null,
    position,
    name: `own ${String(position)}`,
  });
  const assigned = (position: number, deadline: string | null): Named => ({
    kind: 'assigned',
    deadline,
    position,
    name: `assigned ${String(position)}`,
  });

  it('teaches deadline assignments earliest first, then other assignments, then own (R-145)', () => {
    const entries = [
      own(0),
      assigned(1, null),
      assigned(2, '2026-11-01'),
      assigned(3, '2026-10-30'),
    ];
    expect(learnOrder(entries).map((e) => e.position)).toEqual([3, 2, 1, 0]);
  });

  it('keeps the entries it is given, with their own fields', () => {
    expect(learnOrder([own(0)])).toEqual([own(0)]);
  });

  it('breaks a tie in rank and deadline by position', () => {
    expect(
      learnOrder([
        own(5),
        own(4),
        assigned(3, null),
        assigned(2, null),
        assigned(1, '2026-11-01'),
        assigned(0, '2026-11-01'),
      ]).map((e) => e.position),
    ).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('does not reorder the array it is given', () => {
    const entries = [own(0), assigned(1, null)];
    learnOrder(entries);
    expect(entries.map((e) => e.position)).toEqual([0, 1]);
  });
});

describe('parseTrainingSettings (R-62, R-205, R-238, R-269)', () => {
  // Accepting a suggested pace (R-307) saves its numbers without a form, so
  // every pace must be settings the form would accept (#505).
  it.each(PACE_IDS)('accepts the numbers of the %s pace unchanged', (id) => {
    const pace = settingsOf(id);
    expect(
      parseTrainingSettings({
        ...pace,
        learnArrows: true,
        ownVariationsPerDay: [],
      }),
    ).toEqual({
      ok: true,
      value: { ...pace, learnArrows: true, ownVariationsPerDay: new Map() },
    });
  });

  /** The settings as a form sends them, with each repertoire's field as `own` gives it. */
  const input = (
    over: Partial<TrainingSettingsInput> = {},
  ): TrainingSettingsInput => ({
    reviewBudget: '20',
    breakEvery: '10',
    learningHold: '40',
    variationsPerDay: '1',
    learnArrows: false,
    ownVariationsPerDay: [],
    ...over,
  });

  it('reads the limits, the arrows and each repertoire’s number, blank as the default', () => {
    expect(
      parseTrainingSettings(
        input({
          reviewBudget: ' 40 ',
          variationsPerDay: '0',
          learnArrows: true,
          ownVariationsPerDay: [
            ['r-1', ''],
            ['r-2', '3'],
            ['r-3', ' 0 '],
            ['r-4', '5'],
          ],
        }),
      ),
    ).toEqual({
      ok: true,
      value: {
        reviewBudget: 40,
        breakEvery: 10,
        learningHold: 40,
        variationsPerDay: 0,
        learnArrows: true,
        ownVariationsPerDay: new Map([
          ['r-1', null],
          ['r-2', 3],
          ['r-3', 0],
          ['r-4', 5],
        ]),
      },
    });
  });

  it('reads 5 variations a day as the default', () => {
    const parsed = parseTrainingSettings(input({ variationsPerDay: '5' }));
    expect(parsed.ok && parsed.value.variationsPerDay).toBe(5);
  });

  it('reads no repertoire’s number when none is given', () => {
    const parsed = parseTrainingSettings(input());
    expect(parsed.ok && parsed.value.ownVariationsPerDay).toEqual(new Map());
  });

  it.each([
    ['a session of 9', '9', '1'],
    ['a session of 101', '101', '1'],
    ['a session of 20.5', '20.5', '1'],
    ['a blank session', ' ', '1'],
    ['no session', undefined, '1'],
    ['a session not sent', null, '1'],
    ['a session and a default both out of range', '9', '6'],
  ])(
    'refuses %s as the session size',
    (_name, reviewBudget, variationsPerDay) => {
      expect(
        parseTrainingSettings(
          input({
            reviewBudget,
            variationsPerDay,
            ownVariationsPerDay: [['r-1', '6']],
          }),
        ),
      ).toEqual({
        ok: false,
        refusal: { reason: TRAINING_ISSUES.reviewBudget },
      });
    },
  );

  it.each([
    ['6 variations a day', '6'],
    ['-1 variations a day', '-1'],
    ['1.5 variations a day', '1.5'],
    ['a blank default, which is not 0', ''],
    ['no default', undefined],
    ['a default not sent, which is not 0', null],
  ])(
    'refuses %s as the default, before any repertoire',
    (_name, variationsPerDay) => {
      expect(
        parseTrainingSettings(
          input({ variationsPerDay, ownVariationsPerDay: [['r-1', '6']] }),
        ),
      ).toEqual({
        ok: false,
        refusal: { reason: TRAINING_ISSUES.variationsPerDay },
      });
    },
  );

  it.each(['6', '-1', '1.5', 'ten'])(
    'refuses a repertoire’s %j and names it, the first refused one',
    (value) => {
      expect(
        parseTrainingSettings(
          input({
            ownVariationsPerDay: [
              ['r-1', '4'],
              ['r-2', value],
              ['r-3', '99'],
            ],
          }),
        ),
      ).toEqual({
        ok: false,
        refusal: {
          reason: TRAINING_ISSUES.repertoireVariationsPerDay,
          repertoireId: 'r-2',
        },
      });
    },
  );
});

describe('repertoireVariationsPerDaySchema (R-238, R-269)', () => {
  it.each([
    ['', null],
    ['  ', null],
    [undefined, null],
    ['0', 0],
    ['2', 2],
    ['5', 5],
  ])('reads %j as %j', (input, expected) => {
    expect(repertoireVariationsPerDaySchema.parse(input)).toBe(expected);
  });

  it.each(['-1', '6', '1.5', 'abc'])(
    'refuses %j with the catalogue key',
    (input) => {
      const parsed = repertoireVariationsPerDaySchema.safeParse(input);
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.message).toBe(
        TRAINING_ISSUES.repertoireVariationsPerDay,
      );
    },
  );
});

describe('break and learning hold of the form (R-302, R-303)', () => {
  const form = (
    over: Partial<TrainingSettingsInput>,
  ): TrainingSettingsInput => ({
    reviewBudget: '20',
    breakEvery: '10',
    learningHold: '40',
    variationsPerDay: '1',
    learnArrows: true,
    ownVariationsPerDay: [],
    ...over,
  });

  it.each(['4', '51', '', undefined])(
    'refuses a break every %j',
    (breakEvery) => {
      expect(parseTrainingSettings(form({ breakEvery }))).toEqual({
        ok: false,
        refusal: { reason: TRAINING_ISSUES.breakEvery },
      });
    },
  );

  it.each(['9', '501', '20.5'])('refuses a learning hold of %j', (hold) => {
    expect(parseTrainingSettings(form({ learningHold: hold }))).toEqual({
      ok: false,
      refusal: { reason: TRAINING_ISSUES.learningHold },
    });
  });

  it.each(['', ' ', undefined, null])(
    'reads a blank hold %j as off',
    (hold) => {
      const parsed = parseTrainingSettings(form({ learningHold: hold }));
      expect(parsed.ok && parsed.value.learningHold).toBeNull();
    },
  );
});

describe('paceOfSettings (R-301)', () => {
  it('is the Steady pace for the defaults', () => {
    expect(paceOfSettings(DEFAULT_TRAINING_SETTINGS)).toBe('steady');
  });

  it('is custom once a number is edited', () => {
    expect(
      paceOfSettings({ ...DEFAULT_TRAINING_SETTINGS, reviewBudget: 25 }),
    ).toBe('custom');
  });
});
