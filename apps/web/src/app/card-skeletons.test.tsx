import { act, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import { CardSkeletons } from './card-skeletons';
import FideLoading from './games/opponents/loading';
import InviteLoading from './invite/[token]/loading';
import RepertoiresLoading from './repertoires/(list)/loading';
import SettingsLoading from './settings/loading';

// The app's own word for a page loading, not the repertoire page's.
const LOADING = MESSAGES.nav.loading;

function renderIn(page: JSX.Element): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {page}
    </NextIntlClientProvider>,
  );
}

/** "Loading" is announced once the wait is felt, as on the other loading pages. */
function expectSlowLoading(): void {
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('');
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(status.textContent).toBe(LOADING);
}

/** An element's children, none when it is missing. */
const childrenOf = (element: Element | null | undefined): Element[] =>
  Array.from(element?.children ?? []);

/** `element` is drawn with each of `classes`. */
function expectClasses(
  element: Element | undefined,
  classes: readonly string[],
): void {
  expect([...(element?.classList ?? [])]).toEqual(
    expect.arrayContaining([...classes]),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CardSkeletons (#381 part 6)', () => {
  it('says Loading after about a second, and gives a screen reader nothing else', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <CardSkeletons sizes={['h-10 w-48', 'h-48', 'h-32']} />
      </NextIntlClientProvider>,
    );
    expectSlowLoading();
    // The placeholders and the visible line are hidden; only the live
    // region is read out.
    const readable = Array.from(container.children).filter(
      (child) => child.getAttribute('aria-hidden') !== 'true',
    );
    expect(readable).toHaveLength(1);
    expect(readable[0]?.contains(screen.getByRole('status'))).toBe(true);
    // One placeholder per size, besides that line.
    expect(container.children).toHaveLength(4);
  });
});

describe('the loading pages (#381 part 6)', () => {
  it('Settings is busy under its own header, back to Today', () => {
    renderIn(<SettingsLoading />);
    const main = screen.getByRole('main');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(
      within(main).getByRole('heading', {
        level: 1,
        name: MESSAGES.settings.title,
      }),
    ).toBeDefined();
    expect(
      within(main)
        .getByRole('link', {
          name: MESSAGES.nav.back.replace('{parent}', MESSAGES.nav.today),
        })
        .getAttribute('href'),
    ).toBe('/');
    expectSlowLoading();
  });

  it('Opponents is busy under the Games header, its tab current, and its intro (#484)', () => {
    renderIn(<FideLoading />);
    const main = screen.getByRole('main');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(
      within(main).getByRole('heading', {
        level: 1,
        name: MESSAGES.games.title,
      }),
    ).toBeDefined();
    expect(
      within(main)
        .getByRole('link', { name: MESSAGES.games.opponents.title })
        .getAttribute('aria-current'),
    ).toBe('true');
    expect(within(main).getByText(MESSAGES.fide.intro)).toBeDefined();
    expectSlowLoading();
  });

  it('My repertoires is busy under its header, New and Import PGN holding their places (#412)', () => {
    renderIn(<RepertoiresLoading />);
    const main = screen.getByRole('main');
    expect(main.getAttribute('aria-busy')).toBe('true');
    const title = within(main).getByRole('heading', {
      level: 1,
      name: MESSAGES.repertoires.list.title,
    });
    // The two buttons' blocks sit in the title row, so the title wraps as
    // on the loaded page.
    const buttons = childrenOf(title.parentElement).filter(
      (child) => child.getAttribute('aria-hidden') === 'true',
    );
    expect(buttons).toHaveLength(2);
    for (const button of buttons)
      expectClasses(button, ['h-11', 'rounded-control', 'bg-sunken']);
    expectSlowLoading();
  });

  it('My repertoires is in the shape of the filter and a section of cards (#412)', () => {
    renderIn(<RepertoiresLoading />);
    const main = screen.getByRole('main');
    // The page's own spacing between the header, the filter and the cards.
    expect(main.className.split(' ')).toContain('gap-4');
    const [filter, section] = Array.from(
      main.querySelectorAll(':scope > [aria-hidden="true"]'),
    );
    // The filter: 44px, full width on a phone, its own width from sm.
    expectClasses(filter, ['h-11', 'w-full', 'sm:w-84', 'bg-sunken']);
    // A section: its heading, then four cards with a button, two columns
    // from md, 212px high on a phone and 190px from md.
    const [heading, grid] = childrenOf(section);
    expectClasses(heading, [
      'h-[26px]',
      'w-40',
      'rounded-control',
      'bg-sunken',
    ]);
    expectClasses(grid, ['grid', 'gap-3', 'md:grid-cols-2']);
    const cards = childrenOf(grid);
    expect(cards).toHaveLength(4);
    for (const card of cards)
      expectClasses(card, [
        'h-[212px]',
        'md:h-[190px]',
        'rounded-card',
        'bg-sunken',
      ]);
  });

  it('the invite page is busy in the entry frame', () => {
    renderIn(<InviteLoading />);
    expect(screen.getByRole('link', { name: 'MyChess' })).toBeDefined();
    // The frame's main landmark is what is busy, as on the other pages.
    const main = screen.getByRole('main');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expectSlowLoading();
  });
});
