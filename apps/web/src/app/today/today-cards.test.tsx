import { START_KEY } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type {
  CardTraining,
  RepertoireCardData,
} from '../../server/repertoire-cards';
import { TodayCards } from './today-cards';

const OWN_ID = '3b0c9f6a-8d1e-4f2a-9c3b-5e6f7a8b9c0d';
const ASSIGNED_ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const NOW = new Date('2026-11-30T09:00:00Z');
const badge = MESSAGES.assignment.badge;

const IDLE: CardTraining = {
  standing: {
    counts: { notStarted: 30, skipped: 0, due: 0, learned: 70 },
    mastered: false,
  },
  masteredShare: null,
  due: 0,
  action: null,
};

/** An own repertoire's card, with `training` applied. */
const own = (training: Partial<CardTraining> = {}): RepertoireCardData => ({
  id: OWN_ID,
  name: 'Sicilian Najdorf',
  side: 'white',
  splitKey: START_KEY,
  opening: null,
  variations: 2,
  moves: 100,
  facts: { kind: 'own', updatedAt: NOW, forkCoachName: null, assignedTo: 0 },
  training: { ...IDLE, ...training },
});

/** A paused assignment: todayRows gives it no action (R-46, R-222). */
const PAUSED: RepertoireCardData = {
  id: ASSIGNED_ID,
  name: 'Caro-Kann',
  side: 'black',
  splitKey: START_KEY,
  opening: null,
  variations: 1,
  moves: 40,
  facts: {
    kind: 'assigned',
    coachName: 'Rimantas',
    deadline: '2026-12-03',
    badges: { overdue: true, paused: true, updated: false },
    late: null,
  },
  training: { ...IDLE, due: 4 },
};

function renderRows(cards: readonly RepertoireCardData[]): void {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <TodayCards cards={cards} now={NOW} />
    </NextIntlClientProvider>,
  );
}

/** The list item whose name link is `name`. */
const item = (name: string): HTMLElement => {
  const li = screen.getByRole('link', { name }).closest('li');
  if (li === null) throw new Error(`no item for ${name}`);
  return li;
};

/** The links of `name`'s card, by their text. */
const linksOf = (name: string): (string | null)[] =>
  within(item(name))
    .getAllByRole('link')
    .map((a) => a.textContent);

describe('TodayCards (R-221, R-244, R-251)', () => {
  it('is the region My repertoires with one card per repertoire, in order', () => {
    renderRows([own(), PAUSED]);
    const region = screen.getByRole('region', {
      name: MESSAGES.today.repertoires,
    });
    expect(
      within(region).getByRole('heading', {
        level: 2,
        name: MESSAGES.today.repertoires,
      }),
    ).toBeDefined();
    // Its own heading only: no filter and no sections (R-251).
    expect(within(region).getAllByRole('heading')).toHaveLength(1);
    expect(within(region).queryByRole('navigation')).toBeNull();
    // The list's own items; an assignment's badges are a list inside its card.
    const [list] = within(region).getAllByRole('list');
    expect(
      within(region)
        .getAllByRole('listitem')
        .filter((li) => li.parentElement === list)
        .map((li) => li.querySelector('a')?.textContent),
    ).toEqual(['Sicilian Najdorf', 'Caro-Kann']);
    // One surface for the rows, divided by hairlines (R-311).
    expect(list?.className).toContain('divide-y');
  });

  it('draws each card with its board thumbnail, its link and its meta', () => {
    renderRows([own(), PAUSED]);
    expect(item('Sicilian Najdorf').querySelector('.board-thumb')).not.toBe(
      null,
    );
    expect(
      screen
        .getByRole('link', { name: 'Sicilian Najdorf' })
        .getAttribute('href'),
    ).toBe(`/repertoires/${OWN_ID}`);
    expect(
      screen.getByRole('link', { name: 'Caro-Kann' }).getAttribute('href'),
    ).toBe(`/repertoires/assigned/${ASSIGNED_ID}`);
    const caro = within(item('Caro-Kann'));
    expect(caro.getByText(badge.overdue)).toBeDefined();
    expect(caro.getByText(badge.paused)).toBeDefined();
  });

  it('offers Review N on a card with due moves', () => {
    renderRows([own({ due: 8, action: { kind: 'review', count: 8 } })]);
    expect(linksOf('Sicilian Najdorf')).toEqual([
      'Sicilian Najdorf',
      'Review 8',
    ]);
    expect(
      screen.getByRole('link', { name: 'Review 8' }).getAttribute('href'),
    ).toBe(`/training?mode=review&r=${OWN_ID}`);
  });

  it('offers Learn 1 variation on a card that may learn one today (R-243, R-273)', () => {
    renderRows([own({ action: { kind: 'learn', variationId: 'c1' } })]);
    expect(
      screen
        .getByRole('link', { name: 'Learn 1 variation' })
        .getAttribute('href'),
    ).toBe(`/training?mode=learn&r=${OWN_ID}`);
  });

  it('has no button on a paused assignment or a card without an action', () => {
    renderRows([own(), PAUSED]);
    expect(linksOf('Sicilian Najdorf')).toEqual(['Sicilian Najdorf']);
    expect(linksOf('Caro-Kann')).toEqual(['Caro-Kann']);
  });
});
