import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { ChesscomLinkView } from '../../server/chesscom-link';
import { ChesscomLink } from './chesscom-link';

const actions = vi.hoisted(() => ({
  request: vi.fn<(previous: unknown, form: FormData) => Promise<unknown>>(),
  check: vi.fn<() => Promise<unknown>>(),
  unlink: vi.fn<() => Promise<void>>(),
}));

vi.mock('./chesscom-actions', () => ({
  requestChesscomCodeAction: actions.request,
  checkChesscomCodeAction: actions.check,
  unlinkChesscomAction: actions.unlink,
}));

const c = MESSAGES.settings.chesscom;
const NONE: ChesscomLinkView = { linked: null, pending: null };
const CODE = {
  username: 'Rokas_P',
  code: 'mychess-ab3cd5ef',
  expiresAt: '2026-12-14T10:30:00.000Z',
};
const PENDING: ChesscomLinkView = { linked: null, pending: CODE };

function renderLink(view: ChesscomLinkView): ReturnType<typeof render> {
  return render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ChesscomLink view={view} />
    </NextIntlClientProvider>,
  );
}

const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  actions.request.mockReset().mockResolvedValue({});
  actions.check.mockReset().mockResolvedValue({});
  actions.unlink.mockReset().mockResolvedValue(undefined);
});

describe('ChesscomLink', () => {
  it('asks for the username when nothing is linked or pending', () => {
    renderLink(NONE);
    expect(screen.getByText(c.intro)).toBeDefined();
    const field = screen.getByLabelText<HTMLInputElement>(c.username);
    expect(field.name).toBe('username');
    expect(field.value).toBe('');
    expect(button(c.getCode)).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('sends the typed username for a code', async () => {
    renderLink(NONE);
    fireEvent.change(screen.getByLabelText(c.username), {
      target: { value: 'Rokas_P' },
    });
    fireEvent.click(button(c.getCode));
    await waitFor(() => {
      expect(actions.request).toHaveBeenCalledTimes(1);
    });
    const form = actions.request.mock.calls[0]?.[1];
    expect(form?.get('username')).toBe('Rokas_P');
  });

  it('shows a refused username above the field', async () => {
    actions.request.mockResolvedValue({ refusal: 'chesscom.usernameInvalid' });
    renderLink(NONE);
    fireEvent.click(button(c.getCode));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(
        MESSAGES.chesscom.usernameInvalid,
      );
    });
    expect(screen.getByLabelText(c.username).getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('shows the pending code, the steps and until when it works', () => {
    renderLink(PENDING);
    expect(screen.getByText('Rokas_P')).toBeDefined();
    expect(screen.getByLabelText(c.codeTitle).textContent).toBe(
      'mychess-ab3cd5ef',
    );
    expect(screen.getByText(c.step2)).toBeDefined();
    expect(
      screen.getByText(c.expires.replace('{time}', '12:30')),
    ).toBeDefined();
    expect(screen.queryByLabelText(c.username)).toBeNull();
  });

  it('copies the code', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    renderLink(PENDING);
    fireEvent.click(button(c.copy));
    expect(writeText).toHaveBeenCalledWith('mychess-ab3cd5ef');
    expect(await screen.findByRole('button', { name: c.copied })).toBeDefined();
  });

  it('checks the code and shows a refusal', async () => {
    actions.check.mockResolvedValue({ refusal: 'chesscom.codeNotFound' });
    renderLink(PENDING);
    fireEvent.click(button(c.check));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(
        MESSAGES.chesscom.codeNotFound,
      );
    });
    expect(actions.check).toHaveBeenCalledTimes(1);
  });

  it('starts over with the username filled in, and shows a new code again', () => {
    const { rerender } = renderLink(PENDING);
    fireEvent.click(button(c.startOver));
    expect(screen.getByLabelText<HTMLInputElement>(c.username).value).toBe(
      'Rokas_P',
    );
    expect(screen.queryByLabelText(c.codeTitle)).toBeNull();
    const fresh: ChesscomLinkView = {
      linked: null,
      pending: { ...CODE, code: 'mychess-zz9yy8xx' },
    };
    rerender(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <ChesscomLink view={fresh} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByLabelText(c.codeTitle).textContent).toBe(
      'mychess-zz9yy8xx',
    );
  });

  it('shows the linked username with the way to unlink', async () => {
    renderLink({ linked: { username: 'Rokas_P' }, pending: null });
    expect(
      screen.getByText(c.linkedAs.replace('{username}', 'Rokas_P')),
    ).toBeDefined();
    expect(screen.getByText(c.removeCode)).toBeDefined();
    expect(screen.queryByLabelText(c.username)).toBeNull();
    fireEvent.click(button(c.unlink));
    await waitFor(() => {
      expect(actions.unlink).toHaveBeenCalledTimes(1);
    });
  });
});
