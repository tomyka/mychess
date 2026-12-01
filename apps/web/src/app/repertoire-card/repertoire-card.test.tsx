import { START_KEY, type Standing } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type {
  AssignedCardFacts,
  CardTraining,
  RepertoireCardData,
} from '../../server/repertoire-cards';
import { RepertoireCard } from './repertoire-card';

const NOW = new Date('2026-11-30T09:00:00Z');

/** A standing of these counts. */
const standing = (
  learned: number,
  due: number,
  notStarted: number,
  mastered = false,
): Standing => ({
  counts: { learned, due, notStarted, skipped: 0 },
  mastered,
});

const IDLE: CardTraining = {
  standing: standing(82, 0, 18),
  due: 0,
  action: null,
};

/** The card's training with `over` applied. */
const training = (over: Partial<CardTraining>): CardTraining => ({
  ...IDLE,
  ...over,
});

/** Eight moves due: Review 8. */
const REVIEW_8 = training({ due: 8, action: { kind: 'review', count: 8 } });

const NO_BADGES = { overdue: false, paused: false, updated: false };

/** Jonas's assignment facts with `over` applied. */
const assignedFacts = (
  over: Partial<AssignedCardFacts> = {},
): AssignedCardFacts => ({
  kind: 'assigned',
  coachName: 'Jonas',
  deadline: null,
  badges: NO_BADGES,
  ...over,
});

const card = (over: Partial<RepertoireCardData> = {}): RepertoireCardData => ({
  id: 'r-1',
  name: 'Sicilian, Taimanov',
  side: 'black',
  splitKey: START_KEY,
  opening: null,
  variations: 6,
  moves: 125,
  facts: { kind: 'own', updatedAt: NOW, forkCoachName: null, assignedTo: 0 },
  training: IDLE,
  ...over,
});

function show(data: RepertoireCardData): HTMLElement {
  const { container } = render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <ul>
        <RepertoireCard card={data} now={NOW} />
      </ul>
    </NextIntlClientProvider>,
  );
  return container;
}

const l = MESSAGES.repertoires.list;

/** Before each separator's dot, so a meta line never starts with it. */
const NBSP = String.fromCodePoint(0xa0);
const badge = MESSAGES.assignment.badge;

/** The texts an element's aria-describedby points at, in order. */
const descriptionOf = (element: HTMLElement): (string | null | undefined)[] =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent);

const nameLink = (name = 'Sicilian, Taimanov'): HTMLElement =>
  screen.getByRole('link', { name });

/** The card's own list item (an assignment's badges are a list of their own). */
function cardItem(): HTMLElement {
  const [item] = screen.getAllByRole('listitem');
  if (item === undefined) throw new Error('no card rendered');
  return item;
}

const actionLink = (): HTMLElement | null =>
  screen.queryByRole('link', { name: /Review|Learn/u });

describe('RepertoireCard', () => {
  it('opens an own repertoire from its name, in full in its title', () => {
    show(card());
    const link = nameLink();
    expect(link.getAttribute('href')).toBe('/repertoires/r-1');
    expect(link.getAttribute('title')).toBe('Sicilian, Taimanov');
  });

  it('opens an assignment on its assigned page', () => {
    show(card({ facts: assignedFacts() }));
    expect(nameLink().getAttribute('href')).toBe('/repertoires/assigned/r-1');
  });

  it('describes the name link by its side, meta and standing', () => {
    show(
      card({ training: training({ standing: standing(82, 3, 15), due: 3 }) }),
    );
    expect(descriptionOf(nameLink())).toEqual([
      `Black${NBSP}· 6 variations · 125 moves${NBSP}· changed 11:00`,
      '82% learned · 3 due',
    ]);
  });

  it('offers Review N when moves are due, described by the name (R-243)', () => {
    show(card({ training: REVIEW_8 }));
    const review = screen.getByRole('link', { name: 'Review 8' });
    expect(review.getAttribute('href')).toBe('/training?mode=review&r=r-1');
    expect(descriptionOf(review)).toEqual(['Sicilian, Taimanov']);
  });

  it('offers Learn 1 variation when a variation may be learned today, the server picking it (R-243, R-273)', () => {
    show(
      card({
        training: training({ action: { kind: 'learn', variationId: 'c1' } }),
      }),
    );
    const learn = screen.getByRole('link', { name: 'Learn 1 variation' });
    expect(learn.getAttribute('href')).toBe('/training?mode=learn&r=r-1');
    expect(descriptionOf(learn)).toEqual(['Sicilian, Taimanov']);
  });

  it('offers no button when nothing is due or left to learn', () => {
    show(card());
    expect(actionLink()).toBeNull();
  });

  it('shows teaching material with its assignees, no standing and no button (R-230, R-252)', () => {
    show(
      card({
        facts: {
          kind: 'own',
          updatedAt: NOW,
          forkCoachName: null,
          assignedTo: 2,
        },
        training: null,
      }),
    );
    const item = cardItem();
    expect(within(item).getByText('Assigned to 2')).toBeDefined();
    expect(within(item).queryByText(/learned|due|New/u)).toBeNull();
    expect(descriptionOf(nameLink())).toHaveLength(1);
    expect(actionLink()).toBeNull();
  });

  it('shows a paused assignment with its badge and standing, and no button even with moves due (R-243)', () => {
    // The domain gives a paused assignment's row no action (todayRows).
    show(
      card({
        facts: assignedFacts({ badges: { ...NO_BADGES, paused: true } }),
        training: training({ standing: standing(82, 3, 15), due: 3 }),
      }),
    );
    const item = cardItem();
    expect(within(item).getByText(badge.paused)).toBeDefined();
    expect(within(item).getByText('82% learned · 3 due')).toBeDefined();
    expect(actionLink()).toBeNull();
  });

  it('keeps the button outside the name link, so it is its own target', () => {
    show(card({ training: REVIEW_8 }));
    const review = screen.getByRole('link', { name: 'Review 8' });
    expect(nameLink().contains(review)).toBe(false);
    expect(review.contains(nameLink())).toBe(false);
  });

  it('draws the split position as a hidden thumbnail, oriented to the side (R-241)', () => {
    const container = show(card());
    const thumb = container.querySelector('.board-thumb');
    expect(thumb?.getAttribute('aria-hidden')).toBe('true');
    expect(thumb?.querySelectorAll('piece')).toHaveLength(32);
  });

  it('says Mastered on a mastered repertoire’s card (R-178)', () => {
    show(card({ training: training({ standing: standing(21, 0, 0, true) }) }));
    const item = cardItem();
    expect(
      within(item).getByText(MESSAGES.coach.progress.mastered),
    ).toBeDefined();
    expect(within(item).queryByText(/learned/u)).toBeNull();
  });

  it('says New on a repertoire with nothing started', () => {
    show(card({ training: training({ standing: standing(0, 0, 12) }) }));
    expect(within(cardItem()).getByText('New · 12 moves')).toBeDefined();
  });

  it('tags an assignment and gives its coach, deadline, size and badges', () => {
    show(
      card({
        name: 'Itališkoji partija',
        side: 'white',
        variations: 4,
        moves: 96,
        facts: assignedFacts({
          deadline: '2026-10-01',
          badges: { ...NO_BADGES, overdue: true },
        }),
      }),
    );
    expect(descriptionOf(nameLink('Itališkoji partija'))[0]).toBe(
      `White${NBSP}· Jonas${NBSP}· due Oct 1${NBSP}· 4 variations · 96 moves`,
    );
    const item = cardItem();
    expect(within(item).getByText(l.tagAssigned)).toBeDefined();
    expect(within(item).getByText(badge.overdue)).toBeDefined();
  });

  it('says an assignment without a deadline has none', () => {
    show(card({ facts: assignedFacts() }));
    expect(within(cardItem()).getByText(l.noDeadline)).toBeDefined();
  });

  it('shows a deadline in another year with its year', () => {
    show(card({ facts: assignedFacts({ deadline: '2027-01-15' }) }));
    expect(within(cardItem()).getByText('due Jan 15, 2027')).toBeDefined();
  });

  it('puts the tag and badges in the name line, after the name', () => {
    show(
      card({
        facts: assignedFacts({ badges: { ...NO_BADGES, overdue: true } }),
      }),
    );
    const nameLine = nameLink().parentElement;
    expect(
      [...(nameLine?.querySelectorAll('a, span, li') ?? [])]
        .filter((el) => el.children.length === 0)
        .map((el) => el.textContent),
    ).toEqual(['Sicilian, Taimanov', l.tagAssigned, badge.overdue]);
  });

  it('draws Paused as a pill like the other badges, not like a button', () => {
    show(
      card({
        facts: assignedFacts({ badges: { ...NO_BADGES, paused: true } }),
      }),
    );
    const paused = within(cardItem()).getByText(badge.paused);
    const forked = 'border-border-strong text-fg-muted'.split(' ');
    expect([...paused.classList]).toEqual(expect.arrayContaining(forked));
    expect(paused.classList.contains('bg-sunken')).toBe(false);
  });

  it('tags the player’s own copy of an assignment and names its coach after its size and change (#328, R-135)', () => {
    show(
      card({
        facts: {
          kind: 'own',
          updatedAt: NOW,
          forkCoachName: 'Jonas',
          assignedTo: 0,
        },
      }),
    );
    const label = l.forkOf.replace('{coach}', 'Jonas');
    expect(within(cardItem()).getByText(l.tagFork)).toBeDefined();
    expect(descriptionOf(nameLink())[0]).toBe(
      `Black${NBSP}· 6 variations · 125 moves${NBSP}· changed 11:00${NBSP}· ${label}`,
    );
  });

  it('keeps each meta fact on one line, but lets the fork line wrap', () => {
    show(
      card({
        facts: {
          kind: 'own',
          updatedAt: NOW,
          forkCoachName: 'Jonas',
          assignedTo: 1,
        },
      }),
    );
    const meta = within(cardItem());
    const nowrap = (text: string): boolean =>
      meta.getByText(text).classList.contains('whitespace-nowrap');
    expect(nowrap(l.black)).toBe(true);
    expect(nowrap('6 variations · 125 moves')).toBe(true);
    expect(nowrap('changed 11:00')).toBe(true);
    expect(nowrap('Assigned to 1')).toBe(true);
    expect(nowrap(l.forkOf.replace('{coach}', 'Jonas'))).toBe(false);
  });

  it('keeps the separator’s dot off a line start (no-break space before it)', () => {
    show(card());
    expect(descriptionOf(nameLink())[0]).toBe(
      'Black\u00a0· 6 variations · 125 moves\u00a0· changed 11:00',
    );
  });

  it('tags a plain own repertoire with nothing', () => {
    show(card());
    const item = cardItem();
    expect(within(item).queryByText(l.tagFork)).toBeNull();
    expect(within(item).queryByText(l.tagAssigned)).toBeNull();
    expect(within(item).queryByText(/Assigned to/u)).toBeNull();
  });

  it('shows older changes as a date, with the year when it is not this year', () => {
    const changedOn = (updatedAt: Date): RepertoireCardData =>
      card({
        facts: { kind: 'own', updatedAt, forkCoachName: null, assignedTo: 0 },
      });
    show(changedOn(new Date('2026-10-12T09:00:00Z')));
    expect(within(cardItem()).getByText('changed Oct 12')).toBeDefined();
    show(changedOn(new Date('2025-09-02T09:00:00Z')));
    expect(screen.getByText('changed Sep 2, 2025')).toBeDefined();
  });
});
