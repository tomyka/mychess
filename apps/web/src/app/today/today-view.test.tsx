import { START_KEY } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { BRAND } from '../../lib/brand';
import type { TodayForkOffer } from '../../server/assignment-pages';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import type { TodayPage } from '../../server/today-page';
import { TodayView } from './today-view';

vi.mock('./pace-hint-actions', () => ({
  acceptPaceHintAction: vi.fn(),
  dismissPaceHintAction: vi.fn(),
}));
vi.mock('../fork-offer-actions', () => ({
  acceptForkOfferAction: vi.fn(),
  declineForkOfferAction: vi.fn(),
}));

const NOW = new Date('2026-11-30T09:00:00Z');

const CARD: RepertoireCardData = {
  id: '3b0c9f6a-8d1e-4f2a-9c3b-5e6f7a8b9c0d',
  name: 'Sicilian Najdorf',
  side: 'black',
  splitKey: START_KEY,
  opening: null,
  variations: 1,
  moves: 10,
  facts: { kind: 'own', updatedAt: NOW, forkCoachName: null, assignedTo: 0 },
  training: {
    standing: {
      counts: { notStarted: 0, skipped: 0, due: 3, learned: 7 },
      mastered: false,
    },
    masteredShare: null,
    due: 3,
    action: { kind: 'review', count: 3 },
  },
};

const OFFER: TodayForkOffer = {
  id: 'o-1',
  name: 'Karo-Kan gynyba: pagrindai',
  coachName: 'Jonas',
  daysLeft: 30,
};

/** A page with one due repertoire and no offers unless given. */
const page = (over: Partial<TodayPage> = {}): TodayPage => ({
  displayName: 'Rūta',
  summary: {
    due: 3,
    fromGames: 0,
    minutes: 1,
    waiting: 0,
    catchUpDays: 0,
    learningHeld: false,
    pace: 'steady',
    nextDue: null,
    learn: null,
    forecast: [0, 0, 0, 0, 0, 0, 0],
  },
  paceHint: null,
  cards: [CARD],
  offers: [],
  linked: null,
  ...over,
});

function renderView(props: TodayPage): void {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <TodayView {...props} now={NOW} />
    </NextIntlClientProvider>,
  );
}

const headings = (): [string, string | null][] =>
  screen.getAllByRole('heading').map((h) => [h.tagName, h.textContent]);

describe('TodayView (#381 part 2)', () => {
  it('heads the page Today, then the hero and the list', () => {
    renderView(page());
    expect(headings()).toEqual([
      ['H1', MESSAGES.today.title],
      ['H2', MESSAGES.training.today.title],
      ['H2', MESSAGES.today.repertoires],
    ]);
  });

  it('greets the account in a line, not a heading', () => {
    renderView(page());
    const greeting = screen.getByText('Hello, Rūta!');
    expect(greeting.tagName).toBe('P');
    // The wordmark lives in the shell's top bar (#381).
    expect(screen.queryByText(BRAND)).toBeNull();
  });

  // #381: the ways to the other areas and sign-out moved to the shell.
  it('has no sign-out button and no links to the other areas', () => {
    renderView(page());
    expect(
      screen.queryByRole('button', { name: MESSAGES.app.signOut }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
  });

  it('shows the copies left to keep after the list, the phone order (R-44)', () => {
    renderView(page({ offers: [OFFER] }));
    expect(headings().slice(1)).toEqual([
      ['H2', MESSAGES.training.today.title],
      ['H2', MESSAGES.today.repertoires],
      ['H2', MESSAGES.forkOffer.title],
      ['H3', OFFER.name],
    ]);
    expect(
      screen.getByRole('button', { name: MESSAGES.forkOffer.keep }),
    ).toBeDefined();
  });

  it('has no offers section without offers', () => {
    renderView(page());
    expect(
      screen.queryByRole('heading', { name: MESSAGES.forkOffer.title }),
    ).toBeNull();
  });

  it('welcomes a player with nothing to train, without a list', () => {
    renderView(
      page({
        summary: {
          due: 0,
          fromGames: 0,
          minutes: 0,
          waiting: 0,
          catchUpDays: 0,
          learningHeld: false,
          pace: 'steady',
          nextDue: null,
          learn: null,
          forecast: [0, 0, 0, 0, 0, 0, 0],
        },
        cards: [],
      }),
    );
    expect(screen.getByText(MESSAGES.today.welcome)).toBeDefined();
    expect(
      screen.queryByRole('heading', { name: MESSAGES.today.repertoires }),
    ).toBeNull();
  });

  it('counts the cards for the hero: a player who trains is done, not welcomed', () => {
    renderView(
      page({
        summary: {
          due: 0,
          fromGames: 0,
          minutes: 0,
          waiting: 0,
          catchUpDays: 0,
          learningHeld: false,
          pace: 'steady',
          nextDue: null,
          learn: null,
          forecast: [0, 0, 0, 0, 0, 0, 0],
        },
      }),
    );
    expect(screen.getByText(MESSAGES.today.allDone)).toBeDefined();
    expect(screen.queryByText(MESSAGES.today.welcome)).toBeNull();
  });

  it("lists the repertoire's card, with its board and its own button", () => {
    renderView(page());
    const name = screen.getByRole('link', { name: 'Sicilian Najdorf' });
    expect(name.closest('li')?.querySelector('.board-thumb')).not.toBe(null);
    expect(screen.getByRole('link', { name: 'Review 3' })).toBeDefined();
  });

  it("shows the hero's due state from the summary", () => {
    renderView(page());
    const hero = within(
      screen.getByRole('region', { name: MESSAGES.training.today.title }),
    );
    expect(hero.getByText('reviews · about 1 min')).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: MESSAGES.training.today.start })
        .getAttribute('href'),
    ).toBe('/training?mode=review');
  });

  describe('the linked notice (R-234)', () => {
    const NOTICE = 'You are linked with Rimantas';

    it('comes first in the column, before the greeting and the hero', () => {
      renderView(page({ linked: { coachName: 'Rimantas', groupName: null } }));
      const notice = screen.getByText(NOTICE);
      const greeting = screen.getByText('Hello, Rūta!');
      expect(
        notice.compareDocumentPosition(greeting) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // After the screen-reader h1, the first thing in the column.
      const [, first] = Array.from(screen.getByRole('main').children);
      expect(first?.contains(notice)).toBe(true);
    });

    it('is absent without a link just made', () => {
      renderView(page());
      expect(screen.queryByText(NOTICE)).toBeNull();
      expect(
        screen.queryByRole('button', { name: MESSAGES.today.dismiss }),
      ).toBeNull();
    });
  });
});

describe('TodayView, the pace suggestion (R-307)', () => {
  it('shows the suggestion under the hero when there is one', () => {
    renderView(
      page({
        paceHint: { direction: 'down', to: 'gentle', reason: 'accuracy' },
      }),
    );
    expect(
      screen.getByRole('region', {
        name: MESSAGES.training.today.paceHint.down,
      }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Switch to Gentle' }),
    ).toBeDefined();
  });

  it('shows none when there is none', () => {
    renderView(page());
    expect(
      screen.queryByText(MESSAGES.training.today.paceHint.dismiss),
    ).toBeNull();
  });
});
