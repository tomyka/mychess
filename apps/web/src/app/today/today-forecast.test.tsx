import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { TodayForecast } from './today-forecast';

const forecast = MESSAGES.training.today.forecast;

/** Renders the week of `counts` as if it were `now`, in Vilnius. */
function renderWeek(now: string, counts: readonly number[]): HTMLElement {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <TodayForecast counts={counts} />
    </NextIntlClientProvider>,
  ).container;
}

afterEach(() => {
  vi.useRealTimers();
});

/** The days and counts the list reads out. */
const readOut = (): (string | null)[] =>
  within(screen.getByRole('list', { name: forecast.title }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

/** The chart's bars, drawn for the eye alone. */
const bars = (container: HTMLElement): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(
    '[aria-hidden="true"] .bg-learned, [aria-hidden="true"] .bg-due',
  ),
];

/** 11:00 on Tuesday 20 October 2026 in Vilnius. */
const TUESDAY = '2026-10-20T08:00:00Z';
const WEEK = [12, 3, 0, 5, 0, 0, 20] as const;

describe('TodayForecast (R-303, R-311 part 3)', () => {
  it('reads out today and the next six days with their counts', () => {
    renderWeek(TUESDAY, WEEK);
    expect(readOut()).toEqual([
      'Today: 12 reviews',
      'Wed: 3 reviews',
      'Thu: 0 reviews',
      'Fri: 5 reviews',
      'Sat: 0 reviews',
      'Sun: 0 reviews',
      'Mon: 20 reviews',
    ]);
  });

  it('draws each day as its share of the busiest, today in the learned colour', () => {
    const drawn = bars(renderWeek(TUESDAY, WEEK));
    expect(drawn.map((bar) => bar.style.height)).toEqual([
      '60%',
      '15%',
      '0%',
      '25%',
      '0%',
      '0%',
      '100%',
    ]);
    expect(drawn.map((bar) => bar.classList.contains('bg-learned'))).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('labels each column with its day and count for the eye', () => {
    const container = renderWeek(TUESDAY, WEEK);
    const chart = container.querySelector('[aria-hidden="true"]');
    expect(chart?.textContent).toBe('Today12Wed3Thu0Fri5Sat0Sun0Mon20');
  });

  it('draws an empty week flat, not divided by nothing', () => {
    const drawn = bars(renderWeek(TUESDAY, [0, 0, 0, 0, 0, 0, 0]));
    expect(drawn.map((bar) => bar.style.height)).toEqual(
      Array.from({ length: 7 }, () => '0%'),
    );
  });

  it('names the days in the player’s time zone across the clock change', () => {
    // 00:30 on Wednesday in Vilnius; Sunday the 25th has 25 hours.
    renderWeek('2026-10-20T21:30:00Z', [1, 1, 1, 1, 1, 1, 1]);
    expect(readOut()).toEqual([
      'Today: 1 review',
      'Thu: 1 review',
      'Fri: 1 review',
      'Sat: 1 review',
      'Sun: 1 review',
      'Mon: 1 review',
      'Tue: 1 review',
    ]);
  });
});
