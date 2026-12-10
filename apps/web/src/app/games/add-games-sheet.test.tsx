import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { COMPACT_PRIMARY, PRIMARY_BUTTON } from '../buttons';
import { AddGamesSheet, type LichessSource } from './add-games-sheet';

vi.mock('./import-lichess-actions', () => ({
  importFromLichessAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const g = MESSAGES.games;

const NOW = '2026-12-10T12:00:00.000Z';

function show(linked: boolean, look: 'compact' | 'full' = 'compact'): void {
  const lichess: LichessSource = {
    linked,
    synced: { syncedAt: '2026-12-10T09:00:00.000Z', now: NOW },
  };
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="UTC">
      <AddGamesSheet lichess={lichess} look={look} />
    </NextIntlClientProvider>,
  );
}

const opener = (): HTMLElement => screen.getByRole('button', { name: g.add });

function openSheet(): HTMLElement {
  fireEvent.click(opener());
  return screen.getByRole('dialog', { name: g.addSheet.title });
}

describe('AddGamesSheet (#484)', () => {
  it('is one button that says it opens a dialog, closed at first', () => {
    show(true);
    expect(opener().getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.queryByRole('link', { name: g.addSheet.file })).toBeNull();
  });

  it('is the compact button in the title row and the full one in the empty state', () => {
    show(true, 'compact');
    expect(opener().className).toBe(COMPACT_PRIMARY);
  });

  it('is the full button in the empty state', () => {
    show(true, 'full');
    expect(opener().className).toBe(PRIMARY_BUTTON);
  });

  it('offers a PGN file and pasted PGN, each on Add games with its field', () => {
    show(true);
    const sheet = within(openSheet());
    expect(
      sheet.getByRole('link', { name: g.addSheet.file }).getAttribute('href'),
    ).toBe('/games/import?from=file');
    expect(
      sheet.getByRole('link', { name: g.addSheet.paste }).getAttribute('href'),
    ).toBe('/games/import?from=paste');
  });

  it('offers the Lichess sync with its last sync time when Lichess is linked', () => {
    show(true);
    const sheet = within(openSheet());
    expect(
      sheet.getByRole('button', { name: g.importLichess.button }),
    ).toBeDefined();
    expect(
      sheet.getByText(
        g.importLichess.lastSynced.replace('{time}', '3 hours ago'),
      ),
    ).toBeDefined();
  });

  it('offers a way to link Lichess instead when none is linked', () => {
    show(false);
    const sheet = within(openSheet());
    expect(
      sheet
        .getByRole('link', { name: g.importLichess.connect })
        .getAttribute('href'),
    ).toBe('/settings');
    expect(
      sheet.queryByRole('button', { name: g.importLichess.button }),
    ).toBeNull();
  });

  it('closes on Close, back to the button', () => {
    show(true);
    const sheet = within(openSheet());
    fireEvent.click(sheet.getByRole('button', { name: g.addSheet.close }));
    expect(screen.queryByRole('link', { name: g.addSheet.file })).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});
