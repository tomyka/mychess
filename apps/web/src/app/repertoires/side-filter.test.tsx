import type { Side } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { SideFilter } from './side-filter';

const l = MESSAGES.repertoires.list;

function show(side: Side | null): HTMLElement[] {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <SideFilter side={side} />
    </NextIntlClientProvider>,
  );
  return within(
    screen.getByRole('navigation', { name: l.filter }),
  ).getAllByRole('link');
}

describe('SideFilter (R-242, R-248)', () => {
  it('links All, White and Black, each to its own list', () => {
    expect(
      show(null).map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      [l.all, '/repertoires'],
      [l.white, '/repertoires?side=white'],
      [l.black, '/repertoires?side=black'],
    ]);
  });

  it('marks All as chosen when no side is', () => {
    expect(show(null).map((link) => link.getAttribute('aria-current'))).toEqual(
      ['true', null, null],
    );
  });

  it('marks the chosen side', () => {
    expect(
      show('black').map((link) => link.getAttribute('aria-current')),
    ).toEqual([null, null, 'true']);
  });

  it('keeps the chosen segment visible in forced-colors mode (docs/design/README.md)', () => {
    for (const link of show('white')) {
      expect([...link.classList]).toEqual(
        expect.arrayContaining([
          'forced-colors:border-[Canvas]',
          'forced-colors:aria-[current=true]:border-[Highlight]',
        ]),
      );
    }
  });
});
