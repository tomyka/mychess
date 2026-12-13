import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import { AssignmentBadges } from './assignment-badges';
import { MasteredBadge } from './mastered-badge';
import { Pill } from './pill';

describe('Pill', () => {
  it.each(['overdue', 'neutral', 'done', 'mastered'] as const)(
    'marks the %s tone on the pill',
    (tone) => {
      render(<Pill tone={tone}>Word</Pill>);
      expect(screen.getByText('Word').dataset['tone']).toBe(tone);
    },
  );
});

describe('the pills that use it', () => {
  const wrap = (node: ReactNode): void => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        {node}
      </NextIntlClientProvider>,
    );
  };

  it('draws Mastered as the mastered pill', () => {
    wrap(<MasteredBadge />);
    expect(screen.getByText('Mastered').dataset['tone']).toBe('mastered');
  });

  it('draws the assignment badges as neutral outline tags, Overdue in its error tone (R-311)', () => {
    wrap(
      <AssignmentBadges
        flags={{ overdue: true, paused: true, updated: true }}
      />,
    );
    expect(screen.getByText('Overdue').dataset['tone']).toBe('overdue');
    expect(screen.getByText('Paused').dataset['tone']).toBe('neutral');
    expect(screen.getByText('Updated').dataset['tone']).toBe('neutral');
  });
});
