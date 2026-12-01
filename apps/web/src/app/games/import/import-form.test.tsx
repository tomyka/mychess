import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { AddGamesOutcome } from '../../../server/imported-games';
import { ImportForm } from './import-form';

const server = vi.hoisted(() => ({
  add: vi.fn<(input: unknown) => Promise<AddGamesOutcome>>(),
}));

vi.mock('./actions', () => ({ addGamesAction: server.add }));

const i = MESSAGES.games.import;

const PGN = '[White "Rokas"]\n[Black "Jonas"]\n\n1. e4 e5 *\n';

const ADDED: AddGamesOutcome = {
  ok: true,
  summary: {
    added: 2,
    duplicates: 0,
    notStored: [{ game: 3, label: '#3', reason: 'pgn.noMoves' }],
    slotsLeft: 40,
  },
};

beforeEach(() => {
  server.add.mockReset().mockResolvedValue(ADDED);
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ImportForm />
    </NextIntlClientProvider>,
  );
});

const pasteField = (): HTMLTextAreaElement =>
  screen.getByLabelText<HTMLTextAreaElement>(i.paste);

const radio = (name: string): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>('radio', { name });

const submit = (): HTMLElement =>
  screen.getByRole('button', {
    name: new RegExp(`^(${i.submit}|${i.adding})$`),
  });

function paste(text: string): void {
  fireEvent.change(pasteField(), { target: { value: text } });
}

function chooseFile(file: File): void {
  fireEvent.change(screen.getByLabelText(i.file), {
    target: { files: [file] },
  });
}

describe('the add games form', () => {
  it('offers a file, pasted text and the side, Auto first', () => {
    expect(screen.getByLabelText<HTMLInputElement>(i.file).type).toBe('file');
    expect(pasteField().tagName).toBe('TEXTAREA');
    expect(screen.getByRole('group', { name: i.sideTitle })).toBeDefined();
    expect(radio(i.auto).checked).toBe(true);
    expect(radio(i.white).checked).toBe(false);
    expect(radio(i.black).checked).toBe(false);
    expect(screen.getByText(i.autoHint)).toBeDefined();
    expect(submit().textContent).toBe(i.submit);
  });

  it('asks for a file or text when there is neither, without sending', () => {
    fireEvent.click(submit());
    expect(screen.getByRole('status').textContent).toBe(i.noFile);
    expect(server.add).not.toHaveBeenCalled();
  });

  it('treats blank pasted text as nothing', () => {
    paste('  \n ');
    fireEvent.click(submit());
    expect(screen.getByRole('status').textContent).toBe(i.noFile);
    expect(server.add).not.toHaveBeenCalled();
  });

  it('refuses a file over 2 MB in the browser, naming the limit in MB', () => {
    chooseFile(new File(['x'.repeat(2 * 1024 * 1024 + 1)], 'big.pgn'));
    fireEvent.click(submit());
    expect(screen.getByRole('status').textContent).toBe(
      'The file is larger than 2 MB.',
    );
    expect(server.add).not.toHaveBeenCalled();
  });

  it('refuses pasted text over 2 MB in the browser', () => {
    paste('x'.repeat(2 * 1024 * 1024 + 1));
    fireEvent.click(submit());
    expect(screen.getByRole('status').textContent).toBe(
      'The file is larger than 2 MB.',
    );
    expect(server.add).not.toHaveBeenCalled();
  });

  it('sends the pasted text with the side Auto', async () => {
    paste(PGN);
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(server.add).toHaveBeenCalledExactlyOnceWith({
      text: PGN,
      side: 'auto',
    });
  });

  it('sends the side the player chose', async () => {
    paste(PGN);
    fireEvent.click(radio(i.black));
    expect(radio(i.black).checked).toBe(true);
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(server.add).toHaveBeenCalledExactlyOnceWith({
      text: PGN,
      side: 'black',
    });
  });

  it('sends the text of the chosen file', async () => {
    chooseFile(new File([PGN], 'games.pgn'));
    expect(screen.getByText('games.pgn · 1 KB')).toBeDefined();
    fireEvent.click(radio(i.white));
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(server.add).toHaveBeenCalledExactlyOnceWith({
      text: PGN,
      side: 'white',
    });
  });

  it('sends pasted text rather than a file chosen before it', async () => {
    chooseFile(new File(['from the file'], 'games.pgn'));
    paste(PGN);
    expect(screen.queryByText(/games\.pgn/)).toBeNull();
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(server.add).toHaveBeenCalledExactlyOnceWith({
      text: PGN,
      side: 'auto',
    });
  });

  it('disables the button while the games are being added', async () => {
    let finish: (outcome: AddGamesOutcome) => void = () => undefined;
    server.add.mockReturnValue(
      new Promise<AddGamesOutcome>((resolve) => {
        finish = resolve;
      }),
    );
    paste(PGN);
    fireEvent.click(submit());
    await waitFor(() => {
      expect(submit().hasAttribute('disabled')).toBe(true);
    });
    expect(submit().textContent).toBe(i.adding);
    await act(async () => {
      finish(ADDED);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(submit().hasAttribute('disabled')).toBe(false);
    });
    expect(submit().textContent).toBe(i.submit);
  });

  it('shows a refusal above the form, with its limit', async () => {
    server.add.mockResolvedValue({
      ok: false,
      refusal: { reason: 'pgn.tooManyGames', limit: 200 },
    });
    paste(PGN);
    fireEvent.click(submit());
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(
        'The file has more than 200 games.',
      );
    });
    expect(screen.queryByRole('region', { name: i.summaryTitle })).toBeNull();
    expect(pasteField().value).toBe(PGN);
  });

  it('shows a refusal over the upload rate', async () => {
    server.add.mockResolvedValue({
      ok: false,
      refusal: { reason: 'games.tooManyUploads', limit: 10 },
    });
    paste(PGN);
    fireEvent.click(submit());
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(
        MESSAGES.games.tooManyUploads,
      );
    });
  });

  it('shows the summary below the form and clears the source', async () => {
    paste(PGN);
    fireEvent.click(submit());
    const summary = await screen.findByRole('region', {
      name: i.summaryTitle,
    });
    expect(summary.textContent).toContain('2 games added');
    expect(summary.textContent).toContain('Game 3, #3');
    expect(pasteField().value).toBe('');
  });

  it('keeps the form usable: Add more hides the summary and the next upload sends again', async () => {
    paste(PGN);
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    fireEvent.click(screen.getByRole('button', { name: i.more }));
    expect(screen.queryByRole('region', { name: i.summaryTitle })).toBeNull();
    paste('[Event "Two"]\n\n1. d4 *\n');
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(server.add).toHaveBeenCalledTimes(2);
  });

  it('clears an earlier refusal when the next upload succeeds', async () => {
    fireEvent.click(submit());
    expect(screen.getByRole('status').textContent).toBe(i.noFile);
    paste(PGN);
    fireEvent.click(submit());
    await screen.findByRole('region', { name: i.summaryTitle });
    expect(screen.queryByText(i.noFile)).toBeNull();
  });
});
