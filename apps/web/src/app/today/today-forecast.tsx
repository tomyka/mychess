'use client';

import { DAY_MS } from '@mychess/chess';
import { dayStart } from '@mychess/domain';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState, type JSX } from 'react';

/** A forecast day as the hero names it: "Today", then the short weekday. */
interface ForecastDay {
  readonly label: string;
  readonly count: number;
}

/**
 * The days of `counts` named in the player's time zone: the first is today,
 * each after it named at its midday, so a day of 23 or 25 hours keeps its
 * weekday.
 */
function useForecastDays(counts: readonly number[]): ForecastDay[] {
  const t = useTranslations('training.today.forecast');
  const format = useFormatter();
  const [start] = useState(() => dayStart(new Date()).getTime());
  return counts.map((count, index) => ({
    count,
    label:
      index === 0
        ? t('today')
        : format.dateTime(new Date(start + (index + 0.5) * DAY_MS), {
            weekday: 'short',
          }),
  }));
}

/** One day's column: its bar, today's in the learned colour, its name and count. */
function Column({
  day,
  busiest,
  today,
}: {
  readonly day: ForecastDay;
  readonly busiest: number;
  readonly today: boolean;
}): JSX.Element {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs">
      <div className="flex h-16 w-full items-end justify-center">
        <div
          className={`min-h-0.5 w-full max-w-6 rounded-control ${today ? 'bg-learned' : 'bg-due'}`}
          style={{ height: `${String((day.count / busiest) * 100)}%` }}
        />
      </div>
      <span className="text-fg-muted">{day.label}</span>
      <span className="font-mono tabular-nums">{day.count}</span>
    </div>
  );
}

/**
 * Today's week ahead (R-303, R-311 part 3): the Reviews of today and the
 * next six days as columns, each its share of the busiest. The chart is
 * for the eye; a visually hidden list reads the days and counts out.
 */
export function TodayForecast({
  counts,
}: {
  readonly counts: readonly number[];
}): JSX.Element {
  const t = useTranslations('training.today.forecast');
  const titleId = useId();
  const days = useForecastDays(counts);
  const busiest = Math.max(1, ...counts);
  return (
    <div className="flex flex-col justify-end md:w-72 md:shrink-0 md:border-l md:border-border md:pl-6">
      <p id={titleId} className="sr-only">
        {t('title')}
      </p>
      <ul aria-labelledby={titleId} className="sr-only">
        {days.map((day) => (
          <li key={day.label}>
            {t('day', { day: day.label, count: day.count })}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex items-end gap-1">
        {days.map((day, index) => (
          <Column
            key={day.label}
            day={day}
            busiest={busiest}
            today={index === 0}
          />
        ))}
      </div>
    </div>
  );
}
