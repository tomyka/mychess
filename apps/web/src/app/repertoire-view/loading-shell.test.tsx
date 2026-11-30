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

  it('keeps the board row as high as the steps, with nothing at its left: the page opens at the chapter root (R-263)', () => {
    renderShell();
    const row = document.querySelector('[data-skeleton="board-row"]');
    expect(row?.closest('[data-board-row]')).not.toBeNull();
    expect(classesOf(row)).toEqual(
      expect.arrayContaining(['min-h-touch', 'justify-end']),
    );
    expect(row?.childElementCount).toBe(1);
  });

  it('shapes the top bar as the desktop header: back on the first row, the 18px name on its own row (R-266)', () => {
    const main = renderShell();
    const header = main.querySelector('[data-skeleton="top-bar"]');
    expect(classesOf(header)).toEqual(
      expect.arrayContaining(['min-h-touch', 'lg:flex-wrap']),
    );
    const name = header?.querySelector('[data-skeleton="name"]');
    expect(classesOf(name)).toEqual(
      expect.arrayContaining(['lg:order-last', 'lg:basis-full']),
    );
    expect(classesOf(name?.firstElementChild)).toContain('lg:h-7');
  });
});
