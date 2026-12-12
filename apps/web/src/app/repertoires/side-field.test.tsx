import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { SideField } from './side-field';

const c = MESSAGES.repertoires.create;

const show = (node: ReactNode): void => {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {node}
    </NextIntlClientProvider>,
  );
};

const radio = (name: string): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>('radio', { name });

describe('SideField', () => {
  it('offers White and Black as one choice, starting on White', () => {
    show(<SideField />);
    expect(screen.getByRole('group', { name: c.side })).toBeDefined();
    expect(radio(c.white).checked).toBe(true);
    expect(radio(c.black).checked).toBe(false);
  });

  it('shows a held side and reports another choice', () => {
    const onSide = vi.fn();
    show(<SideField held={{ side: 'black', fixed: false, onSide }} />);
    expect(radio(c.black).checked).toBe(true);
    fireEvent.click(radio(c.white));
    expect(onSide).toHaveBeenCalledWith('white');
  });

  it('lets only the held side be chosen when it is fixed', () => {
    show(<SideField held={{ side: 'black', fixed: true, onSide: vi.fn() }} />);
    expect(radio(c.white).disabled).toBe(true);
    expect(radio(c.black).disabled).toBe(false);
  });
});
