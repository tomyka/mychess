import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { AssignmentStatusLine, DeadlineLine } from './assignment-status-line';
import type { LiveStatus } from '@mychess/domain';

const TODAY = '2026-11-27';

// A live assignment's facts: a fork has none, its callers leave it out.
const LIVE: LiveStatus = {
  deadline: null,
  overdue: false,
  paused: false,
  done: false,
};

function show(
  status: Partial<LiveStatus>,
  wording: 'deadlineIn' | 'deadline' = 'deadlineIn',
): HTMLElement {
  const { container } = render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <AssignmentStatusLine
        status={{ ...LIVE, ...status }}
        today={TODAY}
        wording={wording}
      />
    </NextIntlClientProvider>,
  );
  return container;
}

/** The pill reading `name`: a status word with a pill tone. */
const pill = (name: string): HTMLElement => {
  const found = screen.getByText(name);
  expect(found.dataset['tone']).toBeDefined();
  return found;
};

/** The tone `text` is drawn in. */
const tone = (text: string): string | undefined =>
  screen.getByText(text).dataset['tone'];

describe('AssignmentStatusLine (R-231)', () => {
  it('says the deadline and the days to it, in the due tone when near', () => {
    show({ deadline: '2026-11-30' });
    expect(tone('Deadline Nov 30 · in 3 days')).toBe('due');
  });

  it('says "Deadline today" on the day, in the due tone', () => {
    show({ deadline: TODAY });
    expect(tone('Deadline today')).toBe('due');
  });

  it('says one day in the singular', () => {
    show({ deadline: '2026-11-28' });
    expect(screen.getByText('Deadline Nov 28 · in 1 day')).toBeTruthy();
  });

  it('is not amber more than three days away', () => {
    show({ deadline: '2026-12-01' });
    expect(tone('Deadline Dec 1 · in 4 days')).toBe('neutral');
  });

  it('is not amber once done, and shows the Done pill', () => {
    show({ deadline: '2026-11-30', done: true });
    expect(tone('Deadline Nov 30')).toBe('neutral');
    expect(pill('Done').dataset['tone']).toBe('done');
  });

  it('says the passed deadline, then the Overdue pill, when overdue', () => {
    const { textContent } = show({ deadline: '2026-11-01', overdue: true });
    expect(pill('Overdue').dataset['tone']).toBe('overdue');
    expect(textContent).toBe('Deadline Nov 1Overdue');
    expect(screen.queryByText(/in -/u)).toBeNull();
  });

  it('says the passed deadline in "deadline" wording too', () => {
    const { textContent } = show(
      { deadline: '2026-11-01', overdue: true },
      'deadline',
    );
    expect(textContent).toBe('deadline Nov 1Overdue');
  });

  it('shows the Paused pill when paused', () => {
    show({ deadline: '2026-12-20', paused: true });
    expect(pill('Paused').dataset['tone']).toBe('neutral');
    expect(screen.getByText('Deadline Dec 20 · in 23 days')).toBeTruthy();
  });

  it('says "No deadline" without one', () => {
    show({});
    expect(screen.getByText('No deadline')).toBeTruthy();
    expect(screen.queryByText('Done')).toBeNull();
  });

  it('says "deadline Nov 30" where "due" would read as training', () => {
    show({ deadline: '2026-12-20' }, 'deadline');
    expect(tone('deadline Dec 20')).toBe('neutral');
    expect(screen.queryByText(/Due/u)).toBeNull();
  });

  it('keeps the due tone in "deadline" wording when near', () => {
    show({ deadline: '2026-11-30' }, 'deadline');
    expect(tone('deadline Nov 30')).toBe('due');
  });

  it('drops the due tone in "deadline" wording once done', () => {
    show({ deadline: '2026-11-30', done: true }, 'deadline');
    expect(tone('deadline Nov 30')).toBe('neutral');
  });

  it('shows only the Done pill when done without a deadline', () => {
    const container = show({ done: true });
    expect(container.textContent).toBe('Done');
    expect(pill('Done').dataset['tone']).toBe('done');
  });

  it('writes the year of a deadline in another year', () => {
    show({ deadline: '2027-01-15' });
    expect(screen.getByText('Deadline Jan 15, 2027 · in 49 days')).toBeTruthy();
  });
});

function renderIn(children: ReactNode): HTMLElement {
  const { container } = render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      {children}
    </NextIntlClientProvider>,
  );
  return container;
}

describe('AssignmentStatusLine with only its pills', () => {
  it('leaves the deadline to whoever says it, keeping the pills', () => {
    const container = renderIn(
      <AssignmentStatusLine
        status={{ ...LIVE, deadline: '2026-11-30', paused: true }}
        today={TODAY}
        wording="deadline"
        parts="pills"
      />,
    );
    expect(container.textContent).toBe('Paused');
    expect(pill('Paused').dataset['tone']).toBe('neutral');
  });

  it('shows nothing with no pill on', () => {
    const container = renderIn(
      <AssignmentStatusLine
        status={{ ...LIVE, deadline: '2026-11-30' }}
        today={TODAY}
        wording="deadline"
        parts="pills"
      />,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('DeadlineLine: a deadline with no player’s status, as a group’s', () => {
  it('says "deadline Nov 30", in the due tone when near', () => {
    renderIn(<DeadlineLine deadline="2026-11-30" today={TODAY} />);
    expect(tone('deadline Nov 30')).toBe('due');
  });

  it('says when there is none', () => {
    const container = renderIn(<DeadlineLine deadline={null} today={TODAY} />);
    expect(container.textContent).toBe('No deadline');
  });
});
