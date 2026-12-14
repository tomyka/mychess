import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import type { LateDeadline } from '../lib/repertoire-training';
import { DeadlineLate } from './deadline-late';

const raise = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<void>>());

vi.mock('./deadline-raise-actions', () => ({ raiseForDeadlineAction: raise }));

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';

function renderLate(late: LateDeadline): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <DeadlineLate repertoireId={ID} late={late} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  raise.mockReset().mockResolvedValue();
});

describe('DeadlineLate (R-317)', () => {
  it('says how late at this pace, with the raise that finishes in time', () => {
    renderLate({
      kind: 'late',
      daysLate: 4,
      raise: { perDay: 2, daysLate: 0 },
    });
    expect(
      screen.getByText(
        'At this pace you finish about 4 days after the deadline.',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Raise to 2 variations a day' }),
    ).toBeDefined();
    expect(screen.queryByText(/still about/)).toBeNull();
  });

  it('says one day in the singular', () => {
    renderLate({
      kind: 'late',
      daysLate: 1,
      raise: { perDay: 1, daysLate: 0 },
    });
    expect(
      screen.getByText(
        'At this pace you finish about 1 day after the deadline.',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Raise to 1 variation a day' }),
    ).toBeDefined();
  });

  it('raises the repertoire it names in one tap', async () => {
    renderLate({
      kind: 'late',
      daysLate: 4,
      raise: { perDay: 2, daysLate: 0 },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Raise to 2 variations a day' }),
    );
    await waitFor(() => {
      expect(raise).toHaveBeenCalledOnce();
    });
    expect(raise.mock.calls[0]?.[0]).toBe(ID);
  });

  it('shows the new estimate when even 5 a day is late', () => {
    renderLate({
      kind: 'late',
      daysLate: 30,
      raise: { perDay: 5, daysLate: 3 },
    });
    expect(
      screen.getByText('At 5 a day, still about 3 days after the deadline.'),
    ).toBeDefined();
  });

  it('offers no raise at 5 a day already', () => {
    renderLate({ kind: 'late', daysLate: 2, raise: null });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says it will not finish at review only', () => {
    renderLate({ kind: 'never', raise: { perDay: 1, daysLate: 0 } });
    expect(screen.getByText(MESSAGES.training.deadline.never)).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Raise to 1 variation a day' }),
    ).toBeDefined();
  });
});
