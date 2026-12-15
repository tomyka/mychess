import { VARIATION_REFUSALS } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { EmptyPanel, type ScopedRepertoire } from './empty-panel';

const T = MESSAGES.training;
const LINKS = { back: '/', learn: '/l', review: '/r' };
const WAITS = {
  kind: 'variationInProgress',
  refusal: { reason: VARIATION_REFUSALS.inProgress, variationId: 'c1' },
} as const;

function renderPanel(scoped: ScopedRepertoire | null): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <EmptyPanel state={WAITS} nextDue={null} links={LINKS} scoped={scoped} />
    </NextIntlClientProvider>,
  );
}

const heading = (): string | null =>
  screen.getByRole('heading', { level: 2 }).textContent;

describe('EmptyPanel, practice with nothing tracked (R-320)', () => {
  it('says there is nothing to practise yet, and why', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EmptyPanel
          state={{ kind: 'nothingTracked' }}
          nextDue={null}
          links={LINKS}
          scoped={null}
        />
      </NextIntlClientProvider>,
    );
    expect(heading()).toBe(T.empty.nothingTracked.title);
    expect(screen.getByText(T.empty.nothingTracked.body)).toBeDefined();
  });
});

describe('EmptyPanel, a variation in progress (R-270)', () => {
  it('names the variation and opens it on the repertoire page', () => {
    renderPanel({ id: 'r1', kind: 'own', variationTitles: { c1: 'Najdorf' } });
    expect(heading()).toBe('Finish Najdorf first');
    expect(
      screen
        .getByRole('link', { name: T.empty.variationInProgress.open })
        .getAttribute('href'),
    ).toBe('/repertoires/r1?variation=c1');
  });

  it('says a variation is in progress when it has no title for it, still with the way to it', () => {
    renderPanel({ id: 'r1', kind: 'assigned', variationTitles: {} });
    expect(heading()).toBe(T.variation.inProgress);
    expect(
      screen
        .getByRole('link', { name: T.empty.variationInProgress.open })
        .getAttribute('href'),
    ).toBe('/repertoires/assigned/r1?variation=c1');
  });

  it('offers no way to the variation without a scoped repertoire', () => {
    renderPanel(null);
    expect(heading()).toBe(T.variation.inProgress);
    expect(screen.getByText(T.empty.variationInProgress.body)).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
