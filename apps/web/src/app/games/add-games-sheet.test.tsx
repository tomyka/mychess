import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { COMPACT_PRIMARY } from '../buttons';
import { AddGamesSheet, type LinkedSource } from './add-games-sheet';

vi.mock('./import-lichess-actions', () => ({
  importFromLichessAction: vi.fn(),
}));
vi.mock('./import-chesscom-actions', () => ({
  importFromChesscomAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const g = MESSAGES.games;

const NOW = '2026-12-10T12:00:00.000Z';

function show(linked: boolean, chesscomLinked = false): void {
  const lichess: LinkedSource = {
    linked,
    synced: { syncedAt: '2026-12-10T09:00:00.000Z', now: NOW },
  };
  const chesscom: LinkedSource = {
    linked: chesscomLinked,
    synced: { syncedAt: null, now: NOW },
  };
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="UTC">
      <AddGamesSheet lichess={lichess} chesscom={chesscom} />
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

  it('is the compact button of the title row', () => {
    show(true);
    expect(opener().className).toBe(COMPACT_PRIMARY);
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
    ).toBe('/settings/sign-in');
    expect(
      sheet.queryByRole('button', { name: g.importLichess.button }),
    ).toBeNull();
  });

  it('offers a way to link Chess.com when none is linked (#436)', () => {
    show(true);
    const sheet = within(openSheet());
    expect(
      sheet
        .getByRole('link', { name: g.importChesscom.connect })
        .getAttribute('href'),
    ).toBe('/settings/chesscom');
  });

  it('offers the Chess.com sync beside the Lichess one when linked (#436)', () => {
    show(true, true);
    const sheet = within(openSheet());
    expect(
      sheet.getByRole('button', { name: g.importChesscom.button }),
    ).toBeDefined();
    expect(
      sheet.getByRole('button', { name: g.importLichess.button }),
    ).toBeDefined();
    expect(sheet.getByText(g.importChesscom.neverSynced)).toBeDefined();
  });

  it('closes on Close, back to the button', () => {
    show(true);
    const sheet = within(openSheet());
    fireEvent.click(sheet.getByRole('button', { name: g.addSheet.close }));
    expect(screen.queryByRole('link', { name: g.addSheet.file })).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});
