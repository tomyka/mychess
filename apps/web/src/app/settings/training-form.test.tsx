import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { SettingsRepertoire } from '@mychess/db';
import type { TrainingSettingsState } from './actions';
import { TrainingForm } from './training-form';

const server = vi.hoisted(() => ({
  action:
    vi.fn<
      (
        previous: TrainingSettingsState,
        form: FormData,
      ) => Promise<TrainingSettingsState>
    >(),
}));

vi.mock('./actions', () => ({ updateTrainingSettingsAction: server.action }));

const t = MESSAGES.training.settings;

function renderForm(
  learnArrows = true,
  repertoires: readonly SettingsRepertoire[] = [],
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <TrainingForm
        settings={{
          reviewBudget: 20,
          breakEvery: 10,
          learningHold: 40,
          variationsPerDay: 1,
          learnArrows,
        }}
        repertoires={repertoires}
        from={null}
      />
    </NextIntlClientProvider>,
  );
}

/** Two repertoires the player trains: one on the default, one paused with its own 3. */
const ROWS: readonly SettingsRepertoire[] = [
  {
    id: 'r-1',
    name: 'Sicilian',
    side: 'black',
    paused: false,
    variationsPerDay: null,
  },
  {
    id: 'r-2',
    name: 'London',
    side: 'white',
    paused: true,
    variationsPerDay: 3,
  },
];

const fold = (): HTMLDetailsElement => {
  const details = screen
    .getByText(MESSAGES.settings.training.fineTune)
    .closest('details');
  if (details === null) throw new Error('no fold');
  return details;
};

const sessionField = () =>
  screen.getByLabelText<HTMLInputElement>(t.reviewBudgetLabel);
const variationsField = () =>
  screen.getByLabelText<HTMLInputElement>(t.variationsPerDayLabel);
const arrowsBox = () =>
  screen.getByRole<HTMLInputElement>('checkbox', {
    name: t.learnArrowsLabel,
  });
const saveButton = () => screen.getByRole('button', { name: t.submit });
/** The line a refusal shows in, above the form: not the note beside Save. */
const status = (): HTMLElement => {
  const row = saveButton().parentElement;
  const [line] = screen
    .getAllByRole('status')
    .filter((element) => row?.contains(element) !== true);
  if (line === undefined) throw new Error('no refusal line');
  return line;
};
/** The "Saved" note beside Save. */
const saved = () =>
  within(saveButton().parentElement ?? document.body).getByRole('status');

function save(reviewBudget: string, variationsPerDay: string): void {
  fireEvent.change(sessionField(), { target: { value: reviewBudget } });
  fireEvent.change(variationsField(), { target: { value: variationsPerDay } });
  fireEvent.click(screen.getByRole('button', { name: t.submit }));
}

function submitted(): Record<string, FormDataEntryValue> {
  const form = server.action.mock.lastCall?.[1];
  if (form === undefined) throw new Error('the action was not called');
  return Object.fromEntries(form.entries());
}

beforeEach(() => {
  server.action.mockReset().mockResolvedValue({ saved: true });
});

describe('TrainingForm (R-62, R-269)', () => {
  it('shows the current limits, with their ranges', () => {
    renderForm();
    expect(sessionField().value).toBe('20');
    expect(variationsField().value).toBe('1');
    expect(variationsField().min).toBe('0');
    expect(variationsField().max).toBe('5');
    expect(sessionField().getAttribute('aria-describedby')).toContain(
      screen.getByText(t.reviewBudgetHint).id,
    );
    expect(variationsField().getAttribute('aria-describedby')).toContain(
      screen.getByText(t.variationsPerDayHint).id,
    );
    expect(t.variationsPerDayHint).toBe('From 0 to 5; 0 means review only.');
    expect(status().textContent).toBe('');
  });

  it('sends both limits, then says it saved', async () => {
    renderForm();
    save('40', '0');
    await waitFor(() => {
      expect(saved().textContent).toBe('Saved');
    });
    expect(status().textContent).toBe('');
    expect(saveButton().className).toContain('border-border-strong');
    expect(saveButton().className).not.toContain('bg-accent');
    expect(submitted()).toEqual({
      reviewBudget: '40',
      breakEvery: '10',
      learningHold: '40',
      variationsPerDay: '0',
      learnArrows: 'on',
    });
    expect(sessionField().getAttribute('aria-invalid')).toBeNull();
  });

  it('shows the arrows setting, on when stored on, with its hint (R-205)', () => {
    renderForm();
    expect(arrowsBox().checked).toBe(true);
    expect(arrowsBox().getAttribute('aria-describedby')).toContain(
      screen.getByText(t.learnArrowsHint).id,
    );
  });

  it('shows the arrows setting off when stored off', () => {
    renderForm(false);
    expect(arrowsBox().checked).toBe(false);
  });

  it('sends no arrows setting once the box is cleared', async () => {
    renderForm();
    fireEvent.click(arrowsBox());
    save('20', '1');
    await waitFor(() => {
      expect(saved().textContent).toBe('Saved');
    });
    expect(submitted()).toEqual({
      reviewBudget: '20',
      breakEvery: '10',
      learningHold: '40',
      variationsPerDay: '1',
    });
  });

  it('refuses a session of 9, marks that field and keeps what was typed', async () => {
    server.action.mockResolvedValue({
      refusal: 'training.settings.reviewBudget',
    });
    renderForm();
    save('9', '1');
    await waitFor(() => {
      expect(status().textContent).toBe(t.reviewBudget);
    });
    expect(sessionField().value).toBe('9');
    expect(saved().textContent).toBe('');
    expect(sessionField().getAttribute('aria-invalid')).toBe('true');
    expect(sessionField().getAttribute('aria-describedby')).toContain(
      status().id,
    );
    expect(variationsField().getAttribute('aria-invalid')).toBeNull();
  });

  it('refuses 6 variations a day, shows why and marks that field', async () => {
    server.action.mockResolvedValue({
      refusal: 'training.settings.variationsPerDay',
    });
    renderForm();
    save('20', '6');
    await waitFor(() => {
      expect(status().textContent).toBe(
        'Variations a day must be a whole number from 0 to 5.',
      );
    });
    expect(variationsField().value).toBe('6');
    expect(variationsField().getAttribute('aria-invalid')).toBe('true');
    expect(sessionField().getAttribute('aria-invalid')).toBeNull();
  });
});

describe('TrainingForm, the pace first and the numbers folded (#485)', () => {
  it('folds the numbers and the arrows under Fine-tune numbers, closed', () => {
    renderForm();
    expect(fold().open).toBe(false);
    expect(fold().contains(sessionField())).toBe(true);
    expect(fold().contains(variationsField())).toBe(true);
    expect(fold().contains(arrowsBox())).toBe(true);
    expect(
      fold().contains(screen.getByRole('radiogroup', { name: t.pace.title })),
    ).toBe(false);
    expect(fold().contains(saveButton())).toBe(false);
  });

  it('still sends the folded numbers with Save', async () => {
    renderForm();
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(saved().textContent).not.toBe('');
    });
    expect(submitted()).toMatchObject({
      reviewBudget: '20',
      breakEvery: '10',
      learningHold: '40',
      variationsPerDay: '1',
      learnArrows: 'on',
    });
  });

  it('opens the fold when a refusal names a number in it', async () => {
    server.action.mockResolvedValue({
      refusal: 'training.settings.breakEvery',
    });
    renderForm();
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(status().textContent).toBe(t.breakEvery);
    });
    expect(fold().open).toBe(true);
  });
});

describe('TrainingForm, the way to Per repertoire (R-238, #485)', () => {
  const link = () => screen.queryByRole('link', { name: /Per repertoire/u });

  it('says how many repertoires have their own number, and leads there', () => {
    renderForm(true, ROWS);
    expect(link()?.getAttribute('href')).toBe('/settings/training/repertoires');
    expect(link()?.textContent).toBe(
      'Per repertoire1 repertoire with its own number',
    );
  });

  it('says every repertoire is on the default when none has its own', () => {
    renderForm(true, ROWS.slice(0, 1));
    expect(link()?.textContent).toBe(
      'Per repertoireEvery repertoire on the default',
    );
  });

  it('is not there with no repertoires', () => {
    renderForm(true, []);
    expect(link()).toBeNull();
  });

  it('sends no repertoire field: Per repertoire saves its own', async () => {
    renderForm(true, ROWS);
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(saved().textContent).not.toBe('');
    });
    expect(
      Object.keys(submitted()).filter((name) => name.startsWith('repertoire:')),
    ).toEqual([]);
  });
});
