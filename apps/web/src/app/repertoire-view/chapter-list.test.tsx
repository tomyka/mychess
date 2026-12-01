import {
  CHAPTER_REFUSALS,
  ok,
  refuse,
  START_KEY,
  type Chapter,
  type Standing,
} from '@mychess/chess';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import {
  ChapterList,
  type ChapterBuilder,
  type ChapterListProps,
} from './chapter-list';
import type { FieldOutcome } from './field-save';

const at = (id: string, nameSource: Chapter['nameSource']): Chapter => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const CHAPTERS: readonly Chapter[] = [
  at('c1', { kind: 'eco', eco: 'D02' }),
  at('c2', { kind: 'custom', name: 'Prieš karaliaus indą' }),
  at('c3', { kind: 'index', number: 3 }),
];

function renderList(over: Partial<ChapterListProps> = {}) {
  const onSelect = vi.fn<(chapterId: string) => void>();
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ChapterList
        chapters={CHAPTERS}
        chapterId="c2"
        names={{
          taxonomyNames: { c1: 'London System' },
          distinctions: {},
        }}
        onSelect={onSelect}
        {...over}
      />
    </NextIntlClientProvider>,
  );
  return onSelect;
}

/** What joins a move number to its move in a title (R-158). */
const NBSP = ' ';

const rowButtons = () =>
  within(screen.getByRole('list')).getAllByRole('button');

describe('ChapterList (R-275)', () => {
  it('lists every chapter by its title, always open, with no scroller of its own', () => {
    renderList();
    const list = screen.getByRole('list', { name: 'Chapters' });
    expect(rowButtons().map((row) => row.textContent)).toEqual([
      'London System',
      'Prieš karaliaus indą',
      'Chapter 3',
    ]);
    expect(screen.queryByRole('button', { expanded: false })).toBeNull();
    expect(list.className).not.toMatch(/max-h-|overflow-y-auto/);
  });

  it('marks the chapter it names current, tinting its whole row', () => {
    renderList();
    const rows = rowButtons();
    expect(rows[1]?.getAttribute('aria-current')).toBe('true');
    expect(rows[0]?.getAttribute('aria-current')).toBeNull();
    const wrapperOf = (row: HTMLElement | undefined) =>
      classesOf(row?.parentElement);
    expect(wrapperOf(rows[1])).toContain('bg-sunken');
    expect(wrapperOf(rows[0])).not.toContain('bg-sunken');
  });

  it('marks no row current without a chapter named (the first load, R-275)', () => {
    renderList({ chapterId: null });
    for (const row of rowButtons())
      expect(row.getAttribute('aria-current')).toBeNull();
  });

  it('looks tappable: a hover and press tint, dividers, and a trailing chevron while browsing (UX sign-off)', () => {
    renderList({ standings: STANDINGS });
    const list = screen.getByRole('list');
    expect(classesOf(list)).toEqual(
      expect.arrayContaining(['divide-y', 'divide-border']),
    );
    for (const row of rowButtons()) {
      expect(classesOf(row)).toEqual(
        expect.arrayContaining(['hover:bg-sunken', 'active:bg-sunken']),
      );
      const chevron = row.querySelector('svg');
      expect(chevron?.getAttribute('aria-hidden')).toBe('true');
      expect(row.lastElementChild).toBe(chevron);
    }
    // The title and the standing share a column that may shrink beside it.
    const column = within(rowButtons()[0] ?? document.body).getByText(
      'London System',
    ).parentElement;
    expect(classesOf(column)).toEqual(
      expect.arrayContaining(['min-w-0', 'flex-1', 'flex-col']),
    );
    expect(column?.textContent).toContain('40% learned · 4 due');
  });

  it('tells apart chapters named after the same opening (R-158)', () => {
    renderList({
      chapters: [
        at('c1', { kind: 'eco', eco: 'B12' }),
        at('c2', { kind: 'custom', name: 'Mano' }),
        at('c5', { kind: 'eco', eco: 'B11' }),
      ],
      chapterId: 'c5',
      names: {
        taxonomyNames: { c1: 'Caro-Kann Defense', c5: 'Caro-Kann Defense' },
        distinctions: {
          c1: {
            eco: 'B12',
            firstMove: { number: '3.', move: 'e5', position: '' },
          },
          c2: {
            eco: 'B10',
            firstMove: { number: '2.', move: 'c4', position: '' },
          },
          c5: {
            eco: 'B11',
            firstMove: { number: '2.', move: 'Nc3', position: '' },
          },
        },
      },
    });
    expect(rowButtons().map((row) => row.textContent)).toEqual([
      `Caro-Kann Defense (B12, 3.${NBSP}e5)`,
      'Mano',
      `Caro-Kann Defense (B11, 2.${NBSP}Nc3)`,
    ]);
  });

  it('opens a chapter by its row', () => {
    const onSelect = renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Chapter 3' }));
    expect(onSelect).toHaveBeenCalledWith('c3');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('offers no rename, delete, Learn or "I know this" while browsing', () => {
    renderList({ standings: STANDINGS });
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('hands out its list, for focus to return to a row', () => {
    const listRef = createRef<HTMLUListElement>();
    renderList({ listRef });
    expect(listRef.current).toBe(screen.getByRole('list'));
  });

  it('shows nothing for a repertoire without chapters', () => {
    renderList({ chapters: [], chapterId: 'c1' });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });
});

const standing = (counts: Standing['counts'], mastered = false): Standing => ({
  counts,
  mastered,
});

const STANDINGS: Readonly<Record<string, Standing>> = {
  c1: standing({ notStarted: 2, skipped: 0, due: 4, learned: 4 }),
  c2: standing({ notStarted: 18, skipped: 0, due: 0, learned: 0 }),
  c3: standing({ notStarted: 0, skipped: 0, due: 0, learned: 6 }, true),
};

describe('ChapterList’s progress rows (R-225)', () => {
  it('shows each chapter’s standing under its title, with its due count', () => {
    renderList({ standings: STANDINGS });
    const rows = rowButtons();
    expect(
      within(rows[0] ?? document.body).getByText('40% learned · 4 due'),
    ).toBeDefined();
    expect(
      within(rows[1] ?? document.body).getByText('New · 18 moves'),
    ).toBeDefined();
    expect(
      within(rows[2] ?? document.body).getByText('Mastered'),
    ).toBeDefined();
  });

  it('names each row by its title alone, its standing describing it', () => {
    renderList({ standings: STANDINGS });
    const london = screen.getByRole('button', { name: 'London System' });
    const described = london.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe(
      '40% learned · 4 due',
    );
  });

  it('shows titles alone without standings', () => {
    renderList();
    expect(screen.queryByText(/learned|Mastered|New ·/)).toBeNull();
  });
});

const tc = MESSAGES.training.chapter;

/** The texts a row's aria-describedby points at, in order. */
const descriptionOf = (row: HTMLElement | undefined): string[] =>
  (row?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '');

describe('ChapterList’s chapter in progress (R-270)', () => {
  it('marks the chapter in progress and names it on each refused row, as Learn chapter does', () => {
    renderList({
      standings: STANDINGS,
      learnStates: {
        c1: ok({ kind: 'continue', count: 3 }),
        c2: refuse(CHAPTER_REFUSALS.inProgress, { chapterId: 'c1' }),
        c3: refuse(CHAPTER_REFUSALS.inProgress, { chapterId: 'c1' }),
      },
    });
    const rows = rowButtons();
    expect(descriptionOf(rows[0])).toEqual(['40% learned · 4 due', tc.current]);
    // The chapter to finish by its title, as the row names it (R-158).
    expect(descriptionOf(rows[1])).toEqual([
      'New · 18 moves',
      'Finish London System first',
    ]);
    expect(descriptionOf(rows[2])).toEqual([
      'Mastered',
      'Finish London System first',
    ]);
    // Muted, under the standing, inside the row.
    const note = within(rows[1] ?? document.body).getByText(
      'Finish London System first',
    );
    expect(note.className).toContain('text-fg-muted');
  });

  it('says nothing more on a chapter that may start, has nothing new, or waits for tomorrow: the summary’s one limit line says that', () => {
    renderList({
      standings: STANDINGS,
      learnStates: {
        c1: ok({ kind: 'start', count: 3 }),
        c2: refuse(CHAPTER_REFUSALS.nothingNew),
        c3: refuse(CHAPTER_REFUSALS.noneLeftToday),
      },
    });
    const rows = rowButtons();
    expect(descriptionOf(rows[0])).toEqual(['40% learned · 4 due']);
    expect(descriptionOf(rows[1])).toEqual(['New · 18 moves']);
    expect(descriptionOf(rows[2])).toEqual(['Mastered']);
    expect(screen.queryByText(tc.current)).toBeNull();
    expect(screen.queryByText(tc.noneLeftToday)).toBeNull();
  });
});

const c = MESSAGES.repertoires.chapters;

function renderBuilder(over: Partial<ChapterBuilder> = {}, chapterId = 'c2') {
  const builder: ChapterBuilder = {
    disabled: false,
    onAdd: vi.fn(),
    onRename: vi
      .fn<(chapterId: string, name: string) => Promise<FieldOutcome>>()
      .mockResolvedValue({ ok: true }),
    onDelete: vi.fn(),
    ...over,
  };
  renderList({ builder, chapterId });
  return builder;
}

const named = (name: string) => screen.getByRole('button', { name });

/** The chapter row's edits, named by its title. */
const editsOf = (title: string) =>
  within(screen.getByRole('group', { name: title }));

describe('ChapterList in builder mode', () => {
  it('tints the current chapter’s title and its edits together, with no chevron', () => {
    renderBuilder();
    const current = named('Prieš karaliaus indą');
    const wrapper = current.parentElement;
    expect(classesOf(wrapper)).toContain('bg-sunken');
    expect(
      wrapper?.contains(
        editsOf('Prieš karaliaus indą').getByRole('button', {
          name: c.renameShort,
        }),
      ),
    ).toBe(true);
    expect(current.querySelector('svg')).toBeNull();
  });

  it('puts labelled Rename chapter and Delete chapter under every chapter’s title', () => {
    renderBuilder();
    expect(screen.getAllByRole('button', { name: c.renameShort })).toHaveLength(
      3,
    );
    expect(screen.getAllByRole('button', { name: c.deleteShort })).toHaveLength(
      3,
    );
    const rename = editsOf('Chapter 3').getByRole('button', {
      name: c.renameShort,
    });
    expect(precedes(named('Chapter 3'), rename)).toBe(true);
    expect(rename.textContent).toBe(c.renameShort);
  });

  it('adds a chapter from the end of the list', () => {
    const builder = renderBuilder();
    expect(precedes(named('Chapter 3'), named(c.add))).toBe(true);
    fireEvent.click(named(c.add));
    expect(builder.onAdd).toHaveBeenCalledTimes(1);
  });

  it('renames in place, and Escape cancels back to Rename chapter', async () => {
    const builder = renderBuilder({}, 'c3');
    const renameOf3 = () =>
      editsOf('Chapter 3').getByRole('button', { name: c.renameShort });
    fireEvent.click(renameOf3());
    const field = screen.getByRole<HTMLInputElement>('textbox', {
      name: c.renameLabel,
    });
    expect(field.value).toBe('Chapter 3');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(document.activeElement).toBe(renameOf3());
    fireEvent.click(renameOf3());
    fireEvent.change(screen.getByRole('textbox', { name: c.renameLabel }), {
      target: { value: 'Sistema su h3' },
    });
    fireEvent.click(named(c.renameSubmit));
    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull();
    });
    expect(builder.onRename).toHaveBeenCalledWith('c3', 'Sistema su h3');
  });

  it('starts renaming one of two same-named chapters from its own name (R-158)', async () => {
    const onRename = vi
      .fn<(chapterId: string, name: string) => Promise<FieldOutcome>>()
      .mockResolvedValue({ ok: true });
    renderList({
      chapters: [
        at('c1', { kind: 'eco', eco: 'B12' }),
        at('c5', { kind: 'eco', eco: 'B11' }),
      ],
      chapterId: 'c1',
      names: {
        taxonomyNames: { c1: 'Caro-Kann Defense', c5: 'Caro-Kann Defense' },
        distinctions: {
          c1: {
            eco: 'B12',
            firstMove: { number: '3.', move: 'e5', position: '' },
          },
          c5: {
            eco: 'B11',
            firstMove: { number: '2.', move: 'Nc3', position: '' },
          },
        },
      },
      builder: { disabled: false, onAdd: vi.fn(), onRename, onDelete: vi.fn() },
    });
    fireEvent.click(
      editsOf(`Caro-Kann Defense (B12, 3.${NBSP}e5)`).getByRole('button', {
        name: c.renameShort,
      }),
    );
    const field = screen.getByRole<HTMLInputElement>('textbox', {
      name: c.renameLabel,
    });
    expect(field.value).toBe('Caro-Kann Defense');
    fireEvent.click(named(c.renameSubmit));
    await waitFor(() => {
      expect(onRename).toHaveBeenCalledWith('c1', 'Caro-Kann Defense');
    });
  });

  it('keeps the field and says why when a rename is refused', async () => {
    renderBuilder({
      onRename: vi.fn().mockResolvedValue({
        ok: false,
        refusal: 'chapter.nameBlank',
      }),
    });
    fireEvent.click(
      editsOf('Chapter 3').getByRole('button', { name: c.renameShort }),
    );
    fireEvent.click(named(c.renameSubmit));
    expect(await screen.findByText(MESSAGES.chapter.nameBlank)).toBeDefined();
    expect(
      screen
        .getByRole('textbox', { name: c.renameLabel })
        .getAttribute('aria-invalid'),
    ).toBe('true');
  });

  it('deletes only after an inline confirmation, Cancel focused', () => {
    const builder = renderBuilder({}, 'c2');
    const deleteOf1 = () =>
      editsOf('London System').getByRole('button', { name: c.deleteShort });
    fireEvent.click(deleteOf1());
    expect(
      screen.getByText(
        'Delete chapter London System? Its moves that no other chapter uses are deleted with it.',
      ),
    ).toBeDefined();
    expect(document.activeElement).toBe(named(c.deleteCancel));
    fireEvent.click(named(c.deleteCancel));
    expect(builder.onDelete).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(deleteOf1());
    fireEvent.click(deleteOf1());
    const confirmation = within(
      screen.getByText(/^Delete chapter London System\?/u).parentElement ??
        document.body,
    );
    fireEvent.click(
      confirmation.getByRole('button', { name: c.deleteConfirm }),
    );
    expect(builder.onDelete).toHaveBeenCalledWith('c1');
    expect(builder.onDelete).toHaveBeenCalledTimes(1);
  });

  it('disables every chapter edit while saving', () => {
    renderBuilder({ disabled: true });
    expect(named(c.add)).toHaveProperty('disabled', true);
    for (const button of screen.getAllByRole('button', {
      name: new RegExp(`^(${c.renameShort}|${c.deleteShort})$`, 'u'),
    }))
      expect(button).toHaveProperty('disabled', true);
  });
});

/** An element's classes, none for no element. */
function classesOf(element: Element | null | undefined): string[] {
  return (element?.getAttribute('class') ?? '').split(/\s+/u);
}

/** Whether `a` comes before `b` in the document. */
function precedes(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}
