import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { learnPath } from '../../lib/routes';
import type { TodaySummary } from '../../server/training';
import type { HeroState } from './hero-state';
import { TodayHero } from './today-hero';

const t = MESSAGES.training.today;
const today = MESSAGES.today;
/** 08:30 in Vilnius on 27 October 2026. */
const NEXT = new Date('2026-10-27T06:30:00Z');

/** Renders the hero as if it were `now`. */
const at = (now: string): void => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
};

afterEach(() => {
  vi.useRealTimers();
});

/** The hero's Learn teaches variation c1 of r-2. */
const LEARN_C1 = { learn: { repertoireId: 'r-2', variationId: 'c1' } } as const;

/** A summary whose Learn names no repertoire nor variation unless the test says which. */
type HeroSummary = Omit<TodaySummary, 'learn'> & {
  readonly learn?: TodaySummary['learn'];
};

function renderHero(state: HeroState, summary: HeroSummary): void {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <TodayHero state={state} summary={{ learn: null, ...summary }} />
    </NextIntlClientProvider>,
  );
}

const href = (name: string | RegExp): string | null =>
  screen.getByRole('link', { name }).getAttribute('href');

const linkNames = (): (string | null)[] =>
  screen.queryAllByRole('link').map((a) => a.textContent);

describe('TodayHero (R-142, R-148, U1-M1-3)', () => {
  it("is the region named Today's review in every state", () => {
    for (const state of ['due', 'learn', 'done', 'empty'] as const) {
      const { unmount } = render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <TodayHero
            state={state}
            summary={{
              due: 0,
              minutes: 0,
              waiting: 0,
              catchUpDays: 0,
              learningHeld: false,
              pace: 'steady',
              nextDue: null,
              learn: null,
            }}
          />
        </NextIntlClientProvider>,
      );
      expect(screen.getByRole('region', { name: t.title })).toBeDefined();
      expect(
        screen.getByRole('heading', { level: 2, name: t.title }),
      ).toBeDefined();
      unmount();
    }
  });

  it('shows the due count and the time before starting, then both ways in', () => {
    renderHero('due', {
      due: 12,
      minutes: 2,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: NEXT,
      ...LEARN_C1,
    });
    expect(screen.getByText('12 due')).toBeDefined();
    expect(screen.getByText('about 2 min')).toBeDefined();
    expect(linkNames()).toEqual([t.start, 'Learn 1 variation']);
    expect(href(t.start)).toBe('/training?mode=review');
    expect(href('Learn 1 variation')).toBe(
      learnPath('r-2', { variationId: 'c1' }),
    );
    // The next review time is for when nothing is due.
    expect(screen.queryByText(/Next review/u)).toBeNull();
  });

  it('offers no variation when none may be learned today (R-273)', () => {
    // The new moves count is the day's; only the variation decides Learn.
    renderHero('due', {
      due: 4,
      minutes: 1,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: NEXT,
    });
    expect(linkNames()).toEqual([t.start]);
  });

  it('offers a variation when nothing is due, with the next review time', () => {
    at('2026-10-27T03:30:00Z');
    renderHero('learn', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: NEXT,
      ...LEARN_C1,
    });
    expect(screen.getByText(t.nothingDue)).toBeDefined();
    expect(screen.getByText('Next review: in 3 h')).toBeDefined();
    expect(linkNames()).toEqual(['Learn 1 variation']);
  });

  it('starts the variation the next repertoire in learn order teaches (R-145, R-273)', () => {
    renderHero('learn', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: null,
      learn: { repertoireId: 'r-3', variationId: 'c7' },
    });
    expect(href('Learn 1 variation')).toBe(
      '/training?mode=learn&r=r-3&variation=c7',
    );
  });

  it('says nothing of the next review when none is scheduled', () => {
    renderHero('learn', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: null,
      ...LEARN_C1,
    });
    expect(screen.queryByText(/Next review/u)).toBeNull();
  });

  it('says all is done, when the next review is, and offers nothing', () => {
    at('2026-10-27T03:30:00Z');
    renderHero('done', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: NEXT,
    });
    expect(screen.getByText(today.allDone)).toBeDefined();
    expect(screen.getByText('Next review: in 3 h')).toBeDefined();
    expect(linkNames()).toEqual([]);
  });

  it.each<[now: string, text: string]>([
    ['2026-10-27T06:10:00Z', 'Next review: in 20 min'],
    ['2026-10-26T20:30:00Z', 'Next review: in 10 h'],
    ['2026-10-26T05:00:00Z', 'Next review: tomorrow at 08:30'],
    ['2026-10-25T05:00:00Z', 'Next review: October 27 at 08:30'],
  ])('at %s says "%s"', (now, text) => {
    at(now);
    renderHero('done', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: NEXT,
    });
    expect(screen.getByText(text)).toBeDefined();
  });

  it('gives the date when rendered on the server, which has no reader’s clock', () => {
    at('2026-10-27T03:30:00Z');
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <TodayHero
          state="done"
          summary={{
            due: 0,
            minutes: 0,
            waiting: 0,
            catchUpDays: 0,
            learningHeld: false,
            pace: 'steady',
            nextDue: NEXT,
            learn: null,
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Next review: October 27 at 08:30');
  });

  it('welcomes a player with nothing to train and shows the ways to start', () => {
    renderHero('empty', {
      due: 0,
      minutes: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: null,
    });
    expect(screen.getByText(today.welcome)).toBeDefined();
    expect(linkNames()).toEqual([today.create, today.import]);
    expect(href(today.create)).toBe('/repertoires');
    expect(href(today.import)).toBe('/repertoires/import');
  });

  it('keeps every button a 44px target with a focus ring seen on the accent', () => {
    renderHero('due', {
      due: 3,
      minutes: 1,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      nextDue: null,
      ...LEARN_C1,
    });
    expect(screen.getAllByRole('link')).toHaveLength(2);
    for (const link of screen.getAllByRole('link')) {
      expect(link.className).toContain('min-h-touch');
      expect(link.className).toContain('focus-visible:outline-accent-fg');
    }
  });
});

describe('TodayHero, the review budget and the learning hold (R-300, R-302)', () => {
  const LEARN = { learn: { repertoireId: 'r-2', variationId: 'c1' } } as const;
  const base = { minutes: 1, nextDue: null, catchUpDays: 3 };

  it('names the backlog behind today’s share', () => {
    renderHero('due', {
      ...base,
      due: 20,
      waiting: 50,
      learningHeld: false,
      pace: 'steady',
    });
    expect(
      screen.getByText('50 waiting in all. Caught up in about 3 days.'),
    ).toBeDefined();
  });

  it('says today’s reviews are done when the budget is spent', () => {
    renderHero('done', {
      ...base,
      due: 0,
      waiting: 50,
      learningHeld: false,
      pace: 'steady',
    });
    expect(
      screen.getByText(
        "Today's reviews are done. 50 waiting; caught up in about 3 days.",
      ),
    ).toBeDefined();
  });

  it('says nothing of a backlog when today’s share is all of it', () => {
    renderHero('due', {
      ...base,
      due: 5,
      waiting: 5,
      learningHeld: false,
      pace: 'steady',
    });
    expect(screen.queryByText(/waiting/)).toBeNull();
  });

  it('holds learning, naming the override', () => {
    renderHero('due', {
      ...base,
      due: 20,
      waiting: 50,
      learningHeld: true,
      pace: 'steady',
      ...LEARN,
    });
    expect(
      screen.getByText('New variations are on hold while 50 reviews wait.'),
    ).toBeDefined();
    expect(href('Learn anyway')).toBe(learnPath('r-2', { variationId: 'c1' }));
    expect(screen.queryByRole('link', { name: t.learn })).toBeNull();
  });
});

describe('TodayHero, the pace chip (R-301)', () => {
  const base = {
    due: 3,
    minutes: 1,
    nextDue: null,
    waiting: 3,
    catchUpDays: 1,
    learningHeld: false,
  };

  it('names the pace', () => {
    renderHero('due', { ...base, pace: 'gentle' });
    expect(screen.getByText('Pace: Gentle')).toBeDefined();
  });

  it('says Custom once a number was edited', () => {
    renderHero('due', { ...base, pace: 'custom' });
    expect(screen.getByText('Pace: Custom')).toBeDefined();
  });

  it('shows no chip before the player trains a repertoire', () => {
    renderHero('empty', { ...base, pace: 'steady' });
    expect(screen.queryByText(/^Pace:/)).toBeNull();
  });
});
