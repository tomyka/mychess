import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import AddGamesPage from './page';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('./actions', () => ({ addGamesAction: vi.fn() }));

const i = MESSAGES.games.import;

async function open(params: Record<string, string> = {}): Promise<void> {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {await AddGamesPage({ searchParams: Promise.resolve(params) })}
    </NextIntlClientProvider>,
  );
}

describe('the add games page (#434)', () => {
  it('signs in before showing anything', async () => {
    await open();
    expect(server.account).toHaveBeenCalledOnce();
  });

  it('shows the title, the intro and the way back to Games', async () => {
    await open();
    expect(
      screen.getByRole('heading', { level: 1, name: i.title }),
    ).toBeDefined();
    expect(screen.getByText(i.intro)).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Back to Games' }).getAttribute('href'),
    ).toBe('/games');
  });

  it('shows the form', async () => {
    await open();
    expect(screen.getByLabelText(i.file)).toBeDefined();
    expect(screen.getByLabelText(i.paste)).toBeDefined();
    expect(screen.getByRole('radio', { name: i.auto })).toBeDefined();
    expect(screen.getByRole('button', { name: i.submit })).toBeDefined();
  });

  it('focuses the pasted text when the Add games sheet came for it (#484)', async () => {
    await open({ from: 'paste' });
    expect(document.activeElement).toBe(screen.getByLabelText(i.paste));
  });

  it('focuses the file input when the sheet came for a file (#484)', async () => {
    await open({ from: 'file' });
    expect(document.activeElement).toBe(screen.getByLabelText(i.file));
  });

  it('focuses no field without a from', async () => {
    await open();
    expect(document.activeElement).toBe(document.body);
  });
});
