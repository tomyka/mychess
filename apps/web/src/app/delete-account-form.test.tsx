import type { DeletableAccount } from '@mychess/domain';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import { DeleteAccountForm } from './delete-account-form';
import type { DeleteState } from './settings/actions';

const server = vi.hoisted(() => ({
  action:
    vi.fn<(previous: DeleteState, form: FormData) => Promise<DeleteState>>(),
}));

vi.mock('./settings/actions', () => ({
  deleteAccountAction: server.action,
}));

const d = MESSAGES.settings.delete;

const ONBOARDED: DeletableAccount = {
  displayName: 'Rūta Jonaitė',
  email: 'ruta@example.lt',
  onboardedAt: new Date('2026-10-16T08:00:00Z'),
};

// Not yet through onboarding: the Google name is only a prefill (R-86).
const FRESH: DeletableAccount = {
  displayName: 'Ruta J',
  email: 'ruta@example.lt',
  onboardedAt: null,
};

function renderSection(
  account: DeletableAccount = ONBOARDED,
  fresh = true,
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <DeleteAccountForm account={account} fresh={fresh} />
    </NextIntlClientProvider>,
  );
}

// The label as it reads: the catalogue text with the value filled in and
// its <strong> tag dropped.
const field = (label: string, key: string, value: string) =>
  screen.getByLabelText<HTMLInputElement>(
    label.replace(`<strong>{${key}}</strong>`, value),
  );
const typedName = () => field(d.typeName, 'name', 'Rūta Jonaitė');
const typedEmail = () => field(d.typeEmail, 'email', 'ruta@example.lt');
const confirm = () => screen.getByRole('button', { name: d.confirm });
const type = (value: string, input = typedName()) => {
  fireEvent.change(input, { target: { value } });
};
const status = () => screen.getByRole('status');

beforeEach(() => {
  server.action.mockReset().mockResolvedValue({});
});

describe('DeleteAccountForm (R-82)', () => {
  it('says what will be deleted and offers the export first', () => {
    renderSection();
    // The heading is its holder's: the sheet names itself (#381 part 6).
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText(d.whatGoes)).toBeDefined();
    const items = screen.getAllByRole('listitem').map((i) => i.textContent);
    expect(items).toEqual([
      d.items.account,
      d.items.providers,
      d.items.repertoires,
      d.items.sessions,
    ]);
    expect(d.items.repertoires).toBe(
      'your repertoires, their variations, moves, comments and personal notes;',
    );
    expect(screen.getByText(d.irreversible)).toBeDefined();
    const link = screen.getByRole('link', {
      name: 'download your data',
    });
    expect(link.getAttribute('href')).toBe('/api/account/export');
    expect(link.hasAttribute('download')).toBe(true);
    expect(screen.queryByRole('note')).toBeNull();
    expect(status().textContent).toBe('');
  });

  it('asks a session older than a day to sign in again before anything is typed (R-285, R-95, #465)', () => {
    renderSection(ONBOARDED, false);
    // What goes is still said; one note replaces the export and the form.
    expect(screen.getByText(d.irreversible)).toBeDefined();
    expect(screen.getByRole('note').textContent).toBe(d.notFresh);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(server.action).not.toHaveBeenCalled();
  });

  it('shows the display name to type in bold', () => {
    renderSection();
    expect(
      screen.getByText('Rūta Jonaitė', { selector: 'label strong' }),
    ).toBeDefined();
  });

  it('keeps the button disabled until the display name is typed', () => {
    renderSection();
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type('Rūta');
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type('rūta jonaitė');
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type('ruta@example.lt');
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type(' Rūta Jonaitė ');
    expect(confirm().hasAttribute('disabled')).toBe(false);
    type('Rūta Jonaitė!');
    expect(confirm().hasAttribute('disabled')).toBe(true);
  });

  it('sends the typed name', async () => {
    renderSection();
    type('Rūta Jonaitė');
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledTimes(1);
    });
    const form = server.action.mock.lastCall?.[1];
    expect(Object.fromEntries(form?.entries() ?? [])).toEqual({
      confirmation: 'Rūta Jonaitė',
    });
  });

  it('shows the server’s refusal and keeps the typed name', async () => {
    server.action.mockResolvedValue({ refusal: 'account.deleteNameMismatch' });
    renderSection();
    type('Rūta Jonaitė');
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(status().textContent).toBe(MESSAGES.account.deleteNameMismatch);
    });
    expect(typedName().value).toBe('Rūta Jonaitė');
    expect(typedName().getAttribute('aria-invalid')).toBe('true');
  });

  // The action is settled at the end: React entangles async transitions,
  // so one left pending would hold back every later test's.
  it('cannot send twice while deleting', async () => {
    let settle: (state: DeleteState) => void = () => undefined;
    server.action.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    renderSection();
    type('Rūta Jonaitė');
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(confirm().hasAttribute('disabled')).toBe(true);
    });
    settle({});
  });
});

describe('DeleteAccountForm for an account not yet onboarded (R-86)', () => {
  it('asks for the email address, shown in bold, not the prefilled name', () => {
    renderSection(FRESH);
    expect(
      screen.getByText('ruta@example.lt', { selector: 'label strong' }),
    ).toBeDefined();
    expect(typedEmail().getAttribute('type')).toBe('email');
    expect(screen.queryByText('Ruta J')).toBeNull();
  });

  it('keeps the button disabled until the email is typed, in any case', () => {
    renderSection(FRESH);
    type('Ruta J', typedEmail());
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type('jonas@example.lt', typedEmail());
    expect(confirm().hasAttribute('disabled')).toBe(true);
    type(' Ruta@Example.LT ', typedEmail());
    expect(confirm().hasAttribute('disabled')).toBe(false);
  });

  it('sends the typed email and shows the server’s refusal', async () => {
    server.action.mockResolvedValue({ refusal: 'account.deleteEmailMismatch' });
    renderSection(FRESH);
    type('ruta@example.lt', typedEmail());
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(status().textContent).toBe(MESSAGES.account.deleteEmailMismatch);
    });
    const form = server.action.mock.lastCall?.[1];
    expect(Object.fromEntries(form?.entries() ?? [])).toEqual({
      confirmation: 'ruta@example.lt',
    });
  });
});
