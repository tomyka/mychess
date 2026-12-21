import { START_KEY, type Side } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type {
  CardTraining,
  RepertoireCardData,
} from '../../server/repertoire-cards';
import { RepertoireList } from './repertoire-list';

const NOW = new Date('2026-11-30T09:00:00Z');

/** Trained, nothing due nor left to learn today. */
const IDLE: CardTraining = {
  standing: {
    counts: { learned: 10, due: 0, notStarted: 2, skipped: 0 },
    mastered: false,
  },
  masteredShare: null,
  due: 0,
  action: null,
};

const REVIEW: CardTraining = {
  ...IDLE,
  due: 3,
  action: { kind: 'review', count: 3 },
};
const LEARN: CardTraining = {
  ...IDLE,
  action: { kind: 'learn', variationId: 'c1' },
};

/** An own card named `name`, its id the name, of `opening` (none by default). */
const card = (
  name: string,
  side: Side,
  training: CardTraining | null = IDLE,
  opening: string | null = null,
): RepertoireCardData => ({
  id: name,
  name,
  side,
  splitKey: START_KEY,
  opening,
  variations: 1,
  moves: 12,
  facts: {
    kind: 'own',
    updatedAt: NOW,
    forkCoachName: null,
    assignedTo: training === null ? 2 : 0,
  },
  training,
});

function renderList(
  cards: readonly RepertoireCardData[],
  side: Side | null = null,
): void {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <RepertoireList cards={cards} side={side} now={NOW} />
    </NextIntlClientProvider>,
  );
}

const l = MESSAGES.repertoires.list;

/** The repertoire names a section lists, in order. */
const namesIn = (title: string): (string | null)[] =>
  within(screen.getByRole('region', { name: title }))
    .getAllByRole('link', { name: (_, el) => el.hasAttribute('title') })
    .map((link) => link.textContent);

const filter = (): HTMLElement | null =>
  screen.queryByRole('navigation', { name: l.filter });

describe('RepertoireList (R-242)', () => {
  it('lists what needs you today, then what is up to date', () => {
    renderList([card('Londono', 'white', REVIEW), card('Taimanov', 'black')]);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([l.needsYou, l.upToDate]);
    expect(namesIn(l.needsYou)).toEqual(['Londono']);
    expect(namesIn(l.upToDate)).toEqual(['Taimanov']);
  });

  it('keeps the cards’ own order within each section (R-207, R-145)', () => {
    renderList([
      card('Zeta', 'white', REVIEW),
      card('Alpha', 'black', LEARN),
      card('Omega', 'white'),
      card('Beta', 'black'),
    ]);
    expect(namesIn(l.needsYou)).toEqual(['Zeta', 'Alpha']);
    expect(namesIn(l.upToDate)).toEqual(['Omega', 'Beta']);
  });

  it('puts an opening’s rows in one surface, one column at every width, capped at 720px (R-311)', () => {
    renderList([card('Londono', 'white'), card('Taimanov', 'black')]);
    const section = screen.getByRole('region', { name: l.upToDate });
    const [list] = within(section).getAllByRole('list');
    expect(list?.children).toHaveLength(2);
    expect(list?.className).toContain('divide-y');
    expect(list?.className).not.toMatch(/grid-cols/u);
    expect(section.parentElement?.className).toContain('max-w-[720px]');
  });

  it('hides a section with no card (R-250)', () => {
    renderList([card('Londono', 'white')]);
    expect(screen.queryByRole('region', { name: l.needsYou })).toBeNull();
    expect(namesIn(l.upToDate)).toEqual(['Londono']);
  });

  it('shows only the chosen side’s cards (R-242)', () => {
    renderList(
      [card('Londono', 'white', REVIEW), card('Taimanov', 'black', REVIEW)],
      'white',
    );
    expect(namesIn(l.needsYou)).toEqual(['Londono']);
    expect(screen.queryByText('Taimanov')).toBeNull();
  });

  it('says a side has no repertoire, with no section, keeping the filter (R-250)', () => {
    renderList([card('Taimanov', 'black')], 'white');
    expect(screen.getByText(l.emptyWhite)).toBeDefined();
    expect(screen.queryAllByRole('region')).toEqual([]);
    expect(filter()).not.toBeNull();
  });

  it('says nothing is empty under All when there are cards', () => {
    renderList([card('Taimanov', 'black')]);
    expect(screen.queryByText(l.emptyWhite)).toBeNull();
    expect(screen.queryByText(l.emptyBlack)).toBeNull();
  });

  it('collapses to one line, with no filter, when there is no repertoire at all', () => {
    renderList([]);
    expect(screen.getByText(l.empty)).toBeDefined();
    expect(screen.queryAllByRole('heading')).toEqual([]);
    expect(filter()).toBeNull();
  });

  it('lists teaching material under Up to date (R-247)', () => {
    renderList([
      card('Londono', 'white', REVIEW),
      card('Italų', 'white', null),
    ]);
    expect(namesIn(l.upToDate)).toEqual(['Italų']);
  });

  it('groups each section’s cards by opening, A to Z, Other last (R-257 to R-259)', () => {
    const sicilian = 'Sicilian Defense';
    const caro = 'Caro-Kann Defense';
    renderList([
      card('Najdorf', 'black', REVIEW, sicilian),
      card('Empty', 'white', LEARN),
      card('Advance', 'black', REVIEW, caro),
      card('Dragon', 'black', LEARN, sicilian),
      card('Exchange', 'white', IDLE, 'French Defense'),
    ]);
    const today = within(screen.getByRole('region', { name: l.needsYou }));
    expect(
      today.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual([caro, sicilian, l.otherOpening]);
    expect(namesIn(sicilian)).toEqual(['Najdorf', 'Dragon']);
    expect(namesIn(l.otherOpening)).toEqual(['Empty']);
    const upToDate = within(screen.getByRole('region', { name: l.upToDate }));
    expect(
      upToDate.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['French Defense']);
    expect(namesIn(l.upToDate)).toEqual(['Exchange']);
  });

  it('puts the filter above the sections', () => {
    renderList([card('Londono', 'white', REVIEW)]);
    const nav = filter();
    const section = screen.getByRole('region', { name: l.needsYou });
    expect(
      nav === null
        ? 0
        : nav.compareDocumentPosition(section) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
