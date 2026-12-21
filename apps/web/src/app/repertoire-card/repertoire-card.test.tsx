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
  masteredShare: null,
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
  late: null,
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

  it('says when an assignment would finish after its deadline, with the raise (R-317)', () => {
    show(
      card({
        facts: assignedFacts({
          deadline: '2026-12-10',
          late: {
            kind: 'late',
            daysLate: 3,
            raise: { perDay: 2, daysLate: 0 },
          },
        }),
      }),
    );
    const item = within(cardItem());
    expect(
      item.getByText(
        'At this pace you finish about 3 days after the deadline.',
      ),
    ).toBeDefined();
    expect(
      item.getByRole('button', { name: 'Raise to 2 variations a day' }),
    ).toBeDefined();
  });

  it('says nothing of the deadline when in time', () => {
    show(card({ facts: assignedFacts({ deadline: '2026-12-10' }) }));
    expect(screen.queryByText(/after the deadline/u)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('describes the name link by its side, meta and progress counts', () => {
    show(
      card({ training: training({ standing: standing(82, 3, 15), due: 3 }) }),
    );
    expect(descriptionOf(nameLink())).toEqual([
      `Black${NBSP}· 6 variations · 125 moves${NBSP}· changed 11:00`,
      '82 learned · 3 due · 15 to learn',
    ]);
  });

  it('draws the four-state bar, each state in proportion (R-311, R-151)', () => {
    const container = show(
      card({
        training: training({
          standing: {
            counts: { learned: 4, skipped: 1, due: 1, notStarted: 2 },
            mastered: false,
          },
        }),
      }),
    );
    const width = (state: string): string | undefined =>
      container.querySelector<HTMLElement>(`[data-state="${state}"]`)?.style
        .width;
    expect(width('learned')).toBe('50%');
    expect(width('skipped')).toBe('12.5%');
    expect(width('due')).toBe('12.5%');
    expect(
      container
        .querySelector('[data-state="learned"]')
        ?.parentElement?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('gives the share learned at the bar’s right, in mono, and says it to screen readers', () => {
    show(card({ training: training({ standing: standing(20, 51, 54) }) }));
    const percent = within(cardItem()).getByText('16%');
    expect(percent.className).toContain('font-mono');
    expect(percent.getAttribute('aria-hidden')).toBe('true');
    expect(within(cardItem()).getByText('16% learned')).toBeDefined();
  });

  it('says the counts under the bar in its order, due in its tone, leaving out zeros', () => {
    show(
      card({
        training: training({
          standing: {
            counts: { learned: 20, skipped: 2, due: 51, notStarted: 0 },
            mastered: false,
          },
        }),
      }),
    );
    expect(descriptionOf(nameLink())[1]).toBe(
      '20 learned · 2 marked as known · 51 due',
    );
    expect(within(cardItem()).getByText('51 due').dataset['tone']).toBe('due');
  });

  it('ends the counts with the mastered share, in the counts’ muted words (R-322)', () => {
    show(
      card({
        training: training({ standing: standing(82, 3, 15), masteredShare: 8 }),
      }),
    );
    expect(descriptionOf(nameLink())[1]).toBe(
      '82 learned · 3 due · 15 to learn · 8% mastered',
    );
    const share = within(cardItem()).getByText('8% mastered');
    expect(share.dataset['tone']).toBeUndefined();
  });

  it('says no mastered share while none is learned (R-322)', () => {
    show(card({ training: training({ standing: standing(0, 3, 15) }) }));
    expect(descriptionOf(nameLink())[1]).toBe('3 due · 15 to learn');
    expect(within(cardItem()).queryByText(/mastered/u)).toBeNull();
  });

  it('shows the Mastered pill alone, without the share, once all is mastered', () => {
    show(
      card({
        training: training({
          standing: standing(25, 0, 0, true),
          masteredShare: 100,
        }),
      }),
    );
    expect(within(cardItem()).queryByText(/% mastered/u)).toBeNull();
  });

  it('shows no progress for a repertoire without own moves', () => {
    const container = show(
      card({ training: training({ standing: standing(0, 0, 0) }) }),
    );
    expect(container.querySelector('[data-state]')).toBeNull();
    expect(descriptionOf(nameLink())).toHaveLength(1);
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
    expect(within(item).getByText('82% learned')).toBeDefined();
    expect(within(item).getByText('3 due')).toBeDefined();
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
      within(item).getByText(MESSAGES.coach.progress.mastered).dataset['tone'],
    ).toBe('mastered');
    expect(within(item).getByText('100%')).toBeDefined();
    expect(within(item).queryByText('21 learned')).toBeNull();
    expect(descriptionOf(nameLink())[1]).toBe(MESSAGES.coach.progress.mastered);
  });

  it('says all is to learn on a repertoire with nothing started', () => {
    show(card({ training: training({ standing: standing(0, 0, 12) }) }));
    expect(within(cardItem()).getByText('0%')).toBeDefined();
    expect(descriptionOf(nameLink())[1]).toBe('12 to learn');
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
      `White${NBSP}· Jonas${NBSP}· deadline Oct 1${NBSP}· 4 variations · 96 moves`,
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
    expect(within(cardItem()).getByText('deadline Jan 15, 2027')).toBeDefined();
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

  it('draws the tag and Updated as neutral outline tags and Overdue in its error tone (R-311)', () => {
    show(
      card({
        facts: assignedFacts({
          badges: { overdue: true, paused: false, updated: true },
        }),
      }),
    );
    const item = within(cardItem());
    expect(item.getByText(l.tagAssigned).dataset['tone']).toBe('neutral');
    expect(item.getByText(badge.updated).dataset['tone']).toBe('neutral');
    expect(item.getByText(badge.overdue).dataset['tone']).toBe('overdue');
  });

  it('draws Paused as a pill like the other badges, not like a button', () => {
    show(
      card({
        facts: assignedFacts({ badges: { ...NO_BADGES, paused: true } }),
      }),
    );
    expect(within(cardItem()).getByText(badge.paused).dataset['tone']).toBe(
      'neutral',
    );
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

  it('says each meta fact apart, the fork line too', () => {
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
    for (const text of [
      l.black,
      '6 variations · 125 moves',
      'changed 11:00',
      'Assigned to 1',
      l.forkOf.replace('{coach}', 'Jonas'),
    ])
      expect(meta.getByText(text)).toBeDefined();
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
