import type { PaceHint } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { PaceHintCard } from './pace-hint-card';

const actions = vi.hoisted(() => ({
  accept: vi.fn<() => Promise<void>>(),
  dismiss: vi.fn<() => Promise<void>>(),
}));

vi.mock('./pace-hint-actions', () => ({
  acceptPaceHintAction: actions.accept,
  dismissPaceHintAction: actions.dismiss,
}));

const t = MESSAGES.training.today.paceHint;

function renderCard(hint: PaceHint): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <PaceHintCard hint={hint} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  actions.accept.mockReset().mockResolvedValue();
  actions.dismiss.mockReset().mockResolvedValue();
});

describe('PaceHintCard (R-307)', () => {
  it('suggests a pace up for an easy week, naming it', () => {
    renderCard({ direction: 'up', to: 'intensive', reason: 'easy' });
    expect(screen.getByRole('heading', { name: t.up })).toBeDefined();
    expect(screen.getByText(t.easy)).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Switch to Intensive' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: t.dismiss })).toBeDefined();
  });

  it.each([
    ['accuracy', t.accuracy],
    ['backlog', t.backlog],
  ] as const)('suggests a lighter pace down, for %s', (reason, text) => {
    renderCard({ direction: 'down', to: 'gentle', reason });
    expect(screen.getByRole('heading', { name: t.down })).toBeDefined();
    expect(screen.getByText(text)).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Switch to Gentle' }),
    ).toBeDefined();
  });

  it('is a region named by its heading, with the two actions as forms', () => {
    renderCard({ direction: 'up', to: 'steady', reason: 'easy' });
    expect(screen.getByRole('region', { name: t.up })).toBeDefined();
    expect(document.querySelectorAll('form')).toHaveLength(2);
  });
});
