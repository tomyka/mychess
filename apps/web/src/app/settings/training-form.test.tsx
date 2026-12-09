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

const perRepertoire = () =>
  screen.getByRole('group', { name: t.perRepertoireTitle });
const repertoireField = (name: RegExp) =>
  within(perRepertoire()).getByRole<HTMLInputElement>('spinbutton', { name });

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
    expect(
      screen.getByRole('heading', { level: 2, name: t.title }),
    ).toBeDefined();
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

  it('is the settings section #training that training links to', () => {
    renderForm();
    expect(screen.getByRole('region', { name: t.title }).id).toBe('training');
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

describe('TrainingForm, each repertoire’s variations a day (R-238, R-269)', () => {
  it('names the default as such', () => {
    renderForm(true, ROWS);
    expect(variationsField().value).toBe('1');
    expect(t.variationsPerDayLabel).toBe('Variations a day (default)');
  });

  it('lists each repertoire with its side and own number, the default as placeholder', () => {
    renderForm(true, ROWS);
    const sicilian = repertoireField(/Sicilian/u);
    expect(sicilian.value).toBe('');
    expect(sicilian.placeholder).toBe('1');
    expect(sicilian.name).toBe('repertoire:r-1');
    // The list's separator: a no-break space, the dot, a space.
    const separator = MESSAGES.repertoires.list.separator;
    expect(sicilian.labels?.[0]?.textContent).toBe(`Sicilian${separator}Black`);
    const london = repertoireField(/London/u);
    expect(london.value).toBe('3');
    expect(london.name).toBe('repertoire:r-2');
    expect(london.labels?.[0]?.textContent).toBe(
      `London${separator}White Paused`,
    );
    expect(london.min).toBe('0');
    expect(london.max).toBe('5');
  });

  it('says once that an empty field uses the default', () => {
    renderForm(true, ROWS);
    const hint = within(perRepertoire()).getByText(t.perRepertoireHint);
    expect(perRepertoire().getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('lists them in the order given, the learn order', () => {
    renderForm(true, [...ROWS].reverse());
    expect(
      within(perRepertoire())
        .getAllByRole('spinbutton')
        .map((field) => field.getAttribute('name')),
    ).toEqual(['repertoire:r-2', 'repertoire:r-1']);
  });

  it('leaves the list out with no repertoires', () => {
    renderForm(true, []);
    expect(
      screen.queryByRole('group', { name: t.perRepertoireTitle }),
    ).toBeNull();
  });

  it('sends each repertoire’s field with the one Save', async () => {
    server.action.mockResolvedValue({ saved: true });
    renderForm(true, ROWS);
    fireEvent.change(repertoireField(/Sicilian/u), { target: { value: '4' } });
    fireEvent.change(repertoireField(/London/u), { target: { value: '' } });
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(saved().textContent).not.toBe('');
    });
    expect(submitted()).toMatchObject({
      'repertoire:r-1': '4',
      'repertoire:r-2': '',
    });
  });

  it('marks the refused repertoire’s field and keeps what was typed', async () => {
    server.action.mockResolvedValue({
      refusal: 'training.settings.repertoireVariationsPerDay',
      repertoireId: 'r-2',
    });
    renderForm(true, ROWS);
    fireEvent.change(repertoireField(/London/u), { target: { value: '6' } });
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(status().textContent).toBe(
        "A repertoire's variations a day must be empty or a whole number from 0 to 5.",
      );
    });
    const london = repertoireField(/London/u);
    expect(london.value).toBe('6');
    expect(london.getAttribute('aria-invalid')).toBe('true');
    expect(london.getAttribute('aria-describedby')).toBe(status().id);
    expect(
      repertoireField(/Sicilian/u).getAttribute('aria-invalid'),
    ).toBeNull();
    expect(variationsField().getAttribute('aria-invalid')).toBeNull();
  });
});
