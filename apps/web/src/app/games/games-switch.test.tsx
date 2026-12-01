import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { GamesSwitch } from './games-switch';

const g = MESSAGES.games;

function show(current: 'mine' | 'opponents'): HTMLElement[] {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GamesSwitch current={current} />
    </NextIntlClientProvider>,
  );
  return within(
    screen.getByRole('navigation', { name: g.switchLabel }),
  ).getAllByRole('link');
}

describe('GamesSwitch (#434)', () => {
  it('links My games and Opponents, each to its own page', () => {
    expect(
      show('mine').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      [g.mine, '/games'],
      [g.opponents.title, '/games/opponents'],
    ]);
  });

  it('marks My games as the current part', () => {
    expect(
      show('mine').map((link) => link.getAttribute('aria-current')),
    ).toEqual(['true', null]);
  });

  it('marks Opponents as the current part', () => {
    expect(
      show('opponents').map((link) => link.getAttribute('aria-current')),
    ).toEqual([null, 'true']);
  });
});
