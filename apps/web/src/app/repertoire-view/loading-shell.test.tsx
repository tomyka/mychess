import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { RepertoireLoadingShell } from './loading-shell';

function renderShell(): HTMLElement {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <RepertoireLoadingShell />
    </NextIntlClientProvider>,
  );
  return screen.getByRole('main');
}

const classesOf = (element: Element | null | undefined): readonly string[] =>
  (element?.getAttribute('class') ?? '').split(/\s+/u);

describe('RepertoireLoadingShell', () => {
  it('is the page’s own frame, busy, so the board and the card do not jump when the page arrives (R-265)', () => {
    const main = renderShell();
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(classesOf(main)).toContain(
      'lg:h-[calc(var(--board)+var(--bar)+3rem)]',
    );
  });

  it('has the variation list’s bar, the page it becomes: an empty board row keeping its height (R-265, R-275)', () => {
    renderShell();
    const row = document.querySelector('[data-board-row]');
    expect(row?.textContent).toBe('');
    expect(row?.querySelector('[data-skeleton]')).toBeNull();
    expect(classesOf(row)).toEqual(
      expect.arrayContaining(['min-h-15', 'lg:min-h-touch']),
    );
  });

  it('shapes the top bar as the desktop header, the name at 18px (R-266)', () => {
    const main = renderShell();
    const header = main.querySelector('[data-skeleton="top-bar"]');
    const name = header?.querySelector('[data-skeleton="name"]');
    expect(classesOf(name?.firstElementChild)).toContain('lg:h-7');
  });
});
