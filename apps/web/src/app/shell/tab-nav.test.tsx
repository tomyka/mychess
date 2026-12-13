import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { TabNav } from './tab-nav';

const path = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));

const show = (props: { isCoach: boolean; due: number }, at: string) => {
  path.current = at;
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <TabNav {...props} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole('navigation', { name: 'Main' });
};

describe('TabNav', () => {
  it('lists a player four tabs, the current one marked', () => {
    const nav = show({ isCoach: false, due: 0 }, '/repertoires/import');
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Today',
      'Repertoires',
      'Games',
      'Players',
    ]);
    const current = (name: string) =>
      within(nav).getByRole('link', { name }).getAttribute('aria-current');
    expect(current('Repertoires')).toBe('page');
    expect(current('Today')).toBeNull();
  });

  it('gives the current tab one indicator on a phone: accent icon and label, no top edge line (R-311)', () => {
    const nav = show({ isCoach: false, due: 0 }, '/games');
    const games = within(nav).getByRole('link', { name: 'Games' });
    const classes = games.className.split(' ');
    expect(classes).toContain('aria-[current=page]:text-accent');
    // The phone's top edge line is gone; only md's underline is a shadow.
    expect(
      classes.filter((c) => c.includes('aria-[current=page]:shadow')),
    ).toEqual([
      'md:aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)]',
    ]);
    const pill = (name: string) =>
      within(nav).getByRole('link', { name }).firstElementChild?.className;
    expect(pill('Games')).toContain('bg-accent-subtle');
    expect(pill('Today')).not.toContain('bg-accent-subtle');
  });

  it('marks Players current on its page (R-309)', () => {
    const nav = show({ isCoach: false, due: 0 }, '/players');
    const players = within(nav).getByRole('link', { name: 'Players' });
    expect(players.getAttribute('href')).toBe('/players');
    expect(players.getAttribute('aria-current')).toBe('page');
  });

  it('adds Coach last for a coach', () => {
    const nav = show({ isCoach: true, due: 0 }, '/coach/groups/g1');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Today', 'Repertoires', 'Games', 'Players', 'Coach']);
    const coach = within(nav).getByRole('link', { name: 'Coach' });
    expect(coach.getAttribute('href')).toBe('/coach');
    expect(coach.getAttribute('aria-current')).toBe('page');
  });

  it('names the due count on Today, capped at 99+ on the badge', () => {
    const nav = show({ isCoach: false, due: 120 }, '/');
    const today = within(nav).getByRole('link', { name: 'Today, 120 due' });
    expect(today.textContent).toContain('99+');
  });
});
