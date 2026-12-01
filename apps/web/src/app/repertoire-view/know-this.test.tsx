import { lines, type RepertoireMove } from '@mychess/chess';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, TAIMANOV } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import type { KnowCounts, KnowOutcome } from '../repertoires/know-actions';
import { KnowThisInBar } from './know-this';
import { learning, trainNow } from './test-training';

const server = vi.hoisted(() => ({
  count: vi.fn<(form: FormData) => Promise<KnowCounts>>(),
  mark: vi.fn<(form: FormData) => Promise<KnowOutcome>>(),
  again: vi.fn<(form: FormData) => Promise<KnowOutcome>>(),
}));

vi.mock('../repertoires/know-actions', () => ({
  knowCountAction: server.count,
  markKnownAction: server.mark,
  learnAgainAction: server.again,
}));

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const know = MESSAGES.training.know;
const taimanov = graphOf(TAIMANOV, 'black');
const CHAPTER = 'c1';
const [mainLine = []] = lines(taimanov, CHAPTER);
/** ... 5. Nc3 Qc7: Black's own move. */
const AT_QC7 = mainLine.slice(0, 10);

function renderBar(path: readonly RepertoireMove[] = AT_QC7): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <p>outside</p>
      <KnowThisInBar
        training={trainNow({
          repertoireId: ID,
          learn: learning(ID, { chaptersPerDay: 1 }),
        })}
        graph={taimanov}
        chapterId={CHAPTER}
        path={path}
      />
    </NextIntlClientProvider>,
  );
}

const button = (): HTMLElement =>
  screen.getByRole('button', { name: know.iKnowThis });

const choiceNames = (): (string | null)[] =>
  screen
    .getAllByRole('group')
    .map((group) => group.getAttribute('aria-labelledby'))
    .map((id) => (id === null ? null : document.getElementById(id)))
    .map((label) => label?.textContent ?? null);

async function open(): Promise<HTMLElement> {
  fireEvent.click(button());
  await screen.findAllByRole('button', { name: 'Mark known (3 moves)' });
  const popover = document.getElementById(
    button().getAttribute('aria-controls') ?? '',
  );
  if (popover === null) throw new Error('no popover');
  return popover;
}

beforeEach(() => {
  server.count.mockReset();
  server.count.mockResolvedValue({ ok: true, know: 3, again: 0 });
});

describe('KnowThisInBar: "I know this" at the end of the desktop bar (R-253)', () => {
  it('is closed and counts nothing until opened', () => {
    renderBar();
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().hasAttribute('aria-controls')).toBe(false);
    expect(screen.queryAllByRole('group')).toEqual([]);
    expect(server.count).not.toHaveBeenCalled();
  });

  it('opens the move, line and chapter choices upward from the button, right-anchored over the board', async () => {
    renderBar();
    const popover = await open();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(choiceNames()).toEqual([
      'This move, 5... Qc7',
      'This line, 7 moves',
      'This chapter, 11 moves',
    ]);
    const classes = popover.parentElement?.className.split(/\s+/u) ?? [];
    expect(classes).toEqual(
      expect.arrayContaining(['absolute', 'bottom-full', 'right-0']),
    );
    // On the page's surface, over the board, with an edge and a lift that
    // part it from the squares in both themes.
    expect(classes).toEqual(
      expect.arrayContaining([
        'bg-surface',
        'border-border',
        'shadow-popover',
        'z-20',
      ]),
    );
    expect(popover.parentElement?.parentElement?.className).toContain(
      'relative',
    );
  });

  it('puts focus on the first choice’s button once it is counted', async () => {
    renderBar();
    await open();
    const [first] = screen.getAllByRole('group');
    if (first === undefined) throw new Error('no choice');
    const mark = within(first).getByRole('button', {
      name: 'Mark known (3 moves)',
    });
    // It moves once the count has been drawn.
    await waitFor(() => {
      expect(document.activeElement).toBe(mark);
    });
    // The group itself is not made focusable.
    expect(first.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves focus on "I know this" when the first choice has nothing to press', async () => {
    server.count.mockResolvedValue({ ok: true, know: 0, again: 0 });
    renderBar();
    button().focus();
    fireEvent.click(button());
    await screen.findByText('This move is already in review.');
    expect(document.activeElement).toBe(button());
  });

  it('closes on Escape, focus back on the button', async () => {
    renderBar();
    await open();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByRole('group')).toEqual([]);
    expect(document.activeElement).toBe(button());
  });

  it('closes when the button is pressed again, focus staying on it', async () => {
    renderBar();
    await open();
    fireEvent.click(button());
    expect(screen.queryAllByRole('group')).toEqual([]);
    expect(document.activeElement).toBe(button());
  });

  it('closes on a click outside it, and not on one inside', async () => {
    renderBar();
    const popover = await open();
    fireEvent.pointerDown(within(popover).getAllByRole('group')[0] ?? popover);
    expect(screen.getAllByRole('group')).toHaveLength(3);
    act(() => {
      fireEvent.pointerDown(screen.getByText('outside'));
    });
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByRole('group')).toEqual([]);
  });

  it('stops listening once closed: a later Escape does nothing', async () => {
    renderBar();
    await open();
    fireEvent.click(button());
    const other = screen.getByText('outside');
    other.tabIndex = -1;
    other.focus();
    fireEvent.keyDown(other, { key: 'Escape' });
    expect(document.activeElement).toBe(other);
  });

  it('offers only the chapter at the chapter root', async () => {
    renderBar([]);
    fireEvent.click(button());
    expect(choiceNames()).toEqual(['This chapter, 11 moves']);
    await screen.findByRole('button', { name: 'Mark known (3 moves)' });
  });
});
