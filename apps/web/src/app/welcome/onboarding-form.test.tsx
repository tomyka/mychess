import type { PaceId } from '@mychess/chess';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { OnboardingState } from './actions';
import { OnboardingForm } from './onboarding-form';

const server = vi.hoisted(() => ({
  action:
    vi.fn<
      (previous: OnboardingState, form: FormData) => Promise<OnboardingState>
    >(),
}));

vi.mock('./actions', () => ({ completeOnboardingAction: server.action }));

const o = MESSAGES.onboarding;

function renderForm(
  displayName = 'Rūta Jonaitė',
  next: string | null = null,
  suggestedPace: PaceId | null = null,
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <OnboardingForm
        displayName={displayName}
        next={next}
        suggestedPace={suggestedPace}
      />
    </NextIntlClientProvider>,
  );
}

const nameField = () => screen.getByLabelText<HTMLInputElement>(o.displayName);
const status = () => screen.getByRole('status');
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: o.submit }));
};

/** The form the action was last called with, as plain fields. */
function submitted(): Record<string, FormDataEntryValue> {
  const form = server.action.mock.lastCall?.[1];
  if (form === undefined) throw new Error('the action was not called');
  return Object.fromEntries(form.entries());
}

beforeEach(() => {
  server.action.mockReset().mockResolvedValue({});
});

describe('OnboardingForm', () => {
  it('welcomes the account with the name prefilled and its hint (R-81)', () => {
    renderForm('Ruta');
    expect(
      screen.getByRole('heading', { level: 1, name: o.title }),
    ).toBeDefined();
    expect(screen.getByText(o.intro)).toBeDefined();
    expect(nameField().value).toBe('Ruta');
    expect(nameField().getAttribute('aria-describedby')).toBe(
      screen.getByText(o.displayNameHint).id,
    );
    // The only radios are the paces: no language choice (R-217).
    expect(document.querySelector('input[name="locale"]')).toBeNull();
    expect(status().textContent).toBe('');
  });

  it('says the invite from its coach comes next, under the form (R-235)', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <OnboardingForm
          displayName="Ruta"
          next="/invite/x"
          teaser={{ coachDisplayName: 'Rimantas V.', groupName: null }}
        />
      </NextIntlClientProvider>,
    );
    // The name's own period ends the line: the line adds none.
    const line = screen.getByText('Next: the invite from Rimantas V.');
    const save = screen.getByRole('button', { name: o.submit });
    expect(
      save.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says nothing about an invite without a teaser', () => {
    renderForm('Ruta', '/invite/x');
    expect(screen.queryByText(/Next: the invite/u)).toBeNull();
  });

  it('starts with an empty name when no provider gave one', () => {
    renderForm('');
    expect(nameField().value).toBe('');
  });

  it('sends only the typed name', async () => {
    renderForm();
    fireEvent.change(nameField(), { target: { value: 'Rūta' } });
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledTimes(1);
    });
    expect(submitted()).toEqual({ displayName: 'Rūta' });
  });

  it('sends the return path along when there is one (R-81)', async () => {
    const next = `/invite/${'A'.repeat(42)}_`;
    renderForm('Rūta', next);
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledTimes(1);
    });
    expect(submitted()).toEqual({ displayName: 'Rūta', next });
  });

  it('shows a refusal and marks the name field', async () => {
    server.action.mockResolvedValue({ refusal: 'displayName.blank' });
    renderForm('');
    submit();
    await waitFor(() => {
      expect(status().textContent).toBe(MESSAGES.displayName.blank);
    });
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(nameField().getAttribute('aria-describedby')).toContain(status().id);
  });

  it('keeps what was typed after a refusal', async () => {
    server.action.mockResolvedValue({ refusal: 'displayName.tooLong' });
    renderForm();
    const long = 'a'.repeat(51);
    fireEvent.change(nameField(), { target: { value: long } });
    submit();
    await waitFor(() => {
      expect(status().textContent).toBe(MESSAGES.displayName.tooLong);
    });
    expect(nameField().value).toBe(long);
  });

  it('cannot send twice while saving', async () => {
    let answer: (state: OnboardingState) => void = () => undefined;
    server.action.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderForm();
    submit();
    const button = screen.getByRole('button', { name: o.submit });
    await waitFor(() => {
      expect(button.hasAttribute('disabled')).toBe(true);
    });
    answer({});
    await waitFor(() => {
      expect(button.hasAttribute('disabled')).toBe(false);
    });
  });
});

describe('OnboardingForm, the pace (R-301)', () => {
  const paces = () => screen.getAllByRole<HTMLInputElement>('radio');

  it('offers the four paces with none chosen', () => {
    renderForm();
    expect(screen.getByText(o.pace.title)).toBeDefined();
    expect(paces().map((r) => r.value)).toEqual([
      'gentle',
      'steady',
      'intensive',
      'full',
    ]);
    expect(paces().some((r) => r.checked)).toBe(false);
  });

  it('sends the pace chosen, and none when skipped', async () => {
    renderForm();
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledOnce();
    });
    expect(submitted()).not.toHaveProperty('pace');
    server.action.mockClear();
    fireEvent.click(screen.getByRole('radio', { name: /Intensive/ }));
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledOnce();
    });
    expect(submitted()['pace']).toBe('intensive');
  });
});

describe('OnboardingForm, a suggested pace (R-306)', () => {
  it('ticks and names the suggested pace, and says where it comes from', () => {
    renderForm('Rūta Jonaitė', null, 'steady');
    const ticked = screen
      .getAllByRole<HTMLInputElement>('radio')
      .filter((r) => r.checked);
    expect(ticked.map((r) => r.value)).toEqual(['steady']);
    expect(
      screen.getByRole('radio', { name: /Steady \(suggested\)/ }),
    ).toBeDefined();
    expect(screen.getByText(o.pace.suggestedHint)).toBeDefined();
    expect(screen.queryByText(o.pace.hint)).toBeNull();
  });

  it('sends the suggested pace unless the player picks another', async () => {
    renderForm('Rūta Jonaitė', null, 'gentle');
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledOnce();
    });
    expect(submitted()['pace']).toBe('gentle');
    server.action.mockClear();
    fireEvent.click(screen.getByRole('radio', { name: /Full/ }));
    submit();
    await waitFor(() => {
      expect(server.action).toHaveBeenCalledOnce();
    });
    expect(submitted()['pace']).toBe('full');
  });
});
