import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { SettingsRepertoire } from '@mychess/db';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { TrainingSettingsState } from './actions';
import { RepertoireLimitsForm } from './repertoire-limits-form';

const server = vi.hoisted(() => ({
  action:
    vi.fn<
      (
        previous: TrainingSettingsState,
        form: FormData,
      ) => Promise<TrainingSettingsState>
    >(),
}));

vi.mock('./actions', () => ({ updateRepertoireLimitsAction: server.action }));

const t = MESSAGES.training.settings;

function renderForm(repertoires: readonly SettingsRepertoire[]): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <RepertoireLimitsForm repertoires={repertoires} fallback={1} />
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

const perRepertoire = (): HTMLFormElement => {
  const form = screen.getByRole('button', { name: t.submit }).closest('form');
  if (form === null) throw new Error('no form');
  return form;
};
const repertoireField = (name: RegExp) =>
  within(perRepertoire()).getByRole<HTMLInputElement>('spinbutton', { name });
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

function submitted(): Record<string, FormDataEntryValue> {
  const form = server.action.mock.lastCall?.[1];
  if (form === undefined) throw new Error('the action was not called');
  return Object.fromEntries(form.entries());
}

beforeEach(() => {
  server.action.mockReset().mockResolvedValue({ saved: true });
});

describe('RepertoireLimitsForm (R-238, R-269, #485)', () => {
  it('lists each repertoire with its side and own number, the default as placeholder', () => {
    renderForm(ROWS);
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
    renderForm(ROWS);
    const hint = within(perRepertoire()).getByText(t.perRepertoireHint);
    expect(perRepertoire().getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('lists them in the order given, the learn order', () => {
    renderForm([...ROWS].reverse());
    expect(
      within(perRepertoire())
        .getAllByRole('spinbutton')
        .map((field) => field.getAttribute('name')),
    ).toEqual(['repertoire:r-2', 'repertoire:r-1']);
  });

  it('says there is nothing to set with no repertoires', () => {
    renderForm([]);
    expect(
      screen.getByText(MESSAGES.settings.training.perRepertoireEmpty),
    ).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends only the repertoires’ fields, with its one Save', async () => {
    server.action.mockResolvedValue({ saved: true });
    renderForm(ROWS);
    fireEvent.change(repertoireField(/Sicilian/u), { target: { value: '4' } });
    fireEvent.change(repertoireField(/London/u), { target: { value: '' } });
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(saved().textContent).not.toBe('');
    });
    expect(submitted()).toEqual({
      'repertoire:r-1': '4',
      'repertoire:r-2': '',
    });
  });

  it('marks the refused repertoire’s field and keeps what was typed', async () => {
    server.action.mockResolvedValue({
      refusal: 'training.settings.repertoireVariationsPerDay',
      repertoireId: 'r-2',
    });
    renderForm(ROWS);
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
  });
});
