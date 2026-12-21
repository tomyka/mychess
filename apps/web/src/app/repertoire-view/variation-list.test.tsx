import {
  VARIATION_REFUSALS,
  ok,
  refuse,
  START_KEY,
  type Variation,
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
  VariationList,
  type VariationBuilder,
  type VariationListProps,
} from './variation-list';
import type { FieldOutcome } from './field-save';

const at = (id: string, nameSource: Variation['nameSource']): Variation => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const VARIATIONS: readonly Variation[] = [
  at('c1', { kind: 'eco', eco: 'D02' }),
  at('c2', { kind: 'custom', name: 'Prieš karaliaus indą' }),
  at('c3', { kind: 'index', number: 3 }),
];

function renderList(over: Partial<VariationListProps> = {}) {
  const onSelect = vi.fn<(variationId: string) => void>();
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <VariationList
        variations={VARIATIONS}
        variationId="c2"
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

describe('VariationList (R-275)', () => {
  it('lists every variation by its title, always open', () => {
    renderList();
    expect(screen.getByRole('list', { name: 'Variations' })).toBeDefined();
    expect(rowButtons().map((row) => row.textContent)).toEqual([
      'London System',
      'Prieš karaliaus indą',
      'Variation 3',
    ]);
    expect(screen.queryByRole('button', { expanded: false })).toBeNull();
  });

  it('offers Practice on each row with tracked moves, named by its title, none in builder mode (R-320)', () => {
    const practiceHref = (id: string) =>
      id === 'c2' ? null : `/training?mode=practice&r=r1&variation=${id}`;
    renderList({ practiceHref });
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual([
      'Practice London System',
      'Practice Variation 3',
    ]);
    expect(links.map((l) => l.textContent)).toEqual(['Practice', 'Practice']);
    expect(links[1]?.getAttribute('href')).toBe(
      '/training?mode=practice&r=r1&variation=c3',
    );
  });

  it('offers Test yourself on each row with own moves, beside Practice, named by its title (R-321)', () => {
    const practiceHref = (id: string) =>
      id === 'c1' ? `/training?mode=practice&r=r1&variation=${id}` : null;
    const selfTestHref = (id: string) =>
      id === 'c3' ? null : `/training?mode=test&r=r1&variation=${id}`;
    renderList({ practiceHref, selfTestHref });
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual([
      'Practice London System',
      'Test yourself on London System',
      'Test yourself on Prieš karaliaus indą',
    ]);
    expect(links.map((l) => l.textContent)).toEqual([
      'Practice',
      'Test yourself',
      'Test yourself',
    ]);
    expect(links[2]?.getAttribute('href')).toBe(
      '/training?mode=test&r=r1&variation=c2',
    );
  });

  it('offers no Test yourself while building', () => {
    const builder: VariationBuilder = {
      disabled: false,
      onAdd: vi.fn(),
      onRename: vi.fn<VariationBuilder['onRename']>(),
      onDelete: vi.fn(),
    };
    renderList({ builder, selfTestHref: () => '/training?mode=test' });
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('offers no Practice while building, nor without links', () => {
    const builder: VariationBuilder = {
      disabled: false,
      onAdd: vi.fn(),
      onRename: vi.fn<VariationBuilder['onRename']>(),
      onDelete: vi.fn(),
    };
    renderList({ builder, practiceHref: () => '/training?mode=practice' });
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('marks the variation it names current, tinting its whole row', () => {
    renderList();
    const rows = rowButtons();
    expect(rows[1]?.getAttribute('aria-current')).toBe('true');
    expect(rows[0]?.getAttribute('aria-current')).toBeNull();
    const wrapperOf = (row: HTMLElement | undefined) =>
      row?.parentElement?.dataset['state'];
    expect(wrapperOf(rows[1])).toBe('current');
    expect(wrapperOf(rows[0])).toBeUndefined();
  });

  it('marks no row current without a variation named (the first load, R-275)', () => {
    renderList({ variationId: null });
    for (const row of rowButtons())
      expect(row.getAttribute('aria-current')).toBeNull();
  });

  it('ends each row with a decorative chevron while browsing, the title and the standing beside it (UX sign-off)', () => {
    renderList({ standings: STANDINGS });
    for (const row of rowButtons()) {
      const chevron = row.querySelector('svg');
      expect(chevron?.getAttribute('aria-hidden')).toBe('true');
      expect(row.lastElementChild).toBe(chevron);
    }
    // The title and the standing share a column beside it.
    const column = within(rowButtons()[0] ?? document.body).getByText(
      'London System',
    ).parentElement;
    expect(column?.textContent).toContain('40% learned · 4 due');
  });

  it('tells apart variations named after the same opening (R-158)', () => {
    renderList({
      variations: [
        at('c1', { kind: 'eco', eco: 'B12' }),
        at('c2', { kind: 'custom', name: 'Mano' }),
        at('c5', { kind: 'eco', eco: 'B11' }),
      ],
      variationId: 'c5',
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

  it('opens a variation by its row', () => {
    const onSelect = renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Variation 3' }));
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

  it('shows nothing for a repertoire without variations', () => {
    renderList({ variations: [], variationId: 'c1' });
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

describe('VariationList’s progress rows (R-225)', () => {
  it('shows each variation’s standing under its title, with its due count', () => {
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

const tc = MESSAGES.training.variation;

/** The texts a row's aria-describedby points at, in order. */
const descriptionOf = (row: HTMLElement | undefined): string[] =>
  (row?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '');

describe('VariationList’s variation in progress (R-270)', () => {
  it('marks the variation in progress and names it on each refused row, as Learn variation does', () => {
    renderList({
      standings: STANDINGS,
      learnStates: {
        c1: ok({ kind: 'continue', count: 3 }),
        c2: refuse(VARIATION_REFUSALS.inProgress, { variationId: 'c1' }),
        c3: refuse(VARIATION_REFUSALS.inProgress, { variationId: 'c1' }),
      },
    });
    const rows = rowButtons();
    expect(descriptionOf(rows[0])).toEqual(['40% learned · 4 due', tc.current]);
    // The variation to finish by its title, as the row names it (R-158).
    expect(descriptionOf(rows[1])).toEqual([
      'New · 18 moves',
      'Finish London System first',
    ]);
    expect(descriptionOf(rows[2])).toEqual([
      'Mastered',
      'Finish London System first',
    ]);
    // Under the standing, inside the row.
    expect(
      within(rows[1] ?? document.body).getByText('Finish London System first'),
    ).toBeDefined();
  });

  it('says nothing more on a variation that may start, has nothing new, or waits for tomorrow: the summary’s one limit line says that', () => {
    renderList({
      standings: STANDINGS,
      learnStates: {
        c1: ok({ kind: 'start', count: 3 }),
        c2: refuse(VARIATION_REFUSALS.nothingNew),
        c3: refuse(VARIATION_REFUSALS.noneLeftToday),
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

const c = MESSAGES.repertoires.variations;

function renderBuilder(
  over: Partial<VariationBuilder> = {},
  variationId = 'c2',
) {
  const builder: VariationBuilder = {
    disabled: false,
    onAdd: vi.fn(),
    onRename: vi
      .fn<(variationId: string, name: string) => Promise<FieldOutcome>>()
      .mockResolvedValue({ ok: true }),
    onDelete: vi.fn(),
    ...over,
  };
  renderList({ builder, variationId });
  return builder;
}

const named = (name: string) => screen.getByRole('button', { name });

/** The variation row's edits, named by its title. */
const editsOf = (title: string) =>
  within(screen.getByRole('group', { name: title }));

describe('VariationList in builder mode', () => {
  it('tints the current variation’s title and its edits together, with no chevron', () => {
    renderBuilder();
    const current = named('Prieš karaliaus indą');
    const wrapper = current.parentElement;
    expect(wrapper?.dataset['state']).toBe('current');
    expect(
      wrapper?.contains(
        editsOf('Prieš karaliaus indą').getByRole('button', {
          name: c.renameShort,
        }),
      ),
    ).toBe(true);
    expect(current.querySelector('svg')).toBeNull();
  });

  it('puts labelled Rename variation and Delete variation under every variation’s title', () => {
    renderBuilder();
    expect(screen.getAllByRole('button', { name: c.renameShort })).toHaveLength(
      3,
    );
    expect(screen.getAllByRole('button', { name: c.deleteShort })).toHaveLength(
      3,
    );
    const rename = editsOf('Variation 3').getByRole('button', {
      name: c.renameShort,
    });
    expect(precedes(named('Variation 3'), rename)).toBe(true);
    expect(rename.textContent).toBe(c.renameShort);
  });

  it('adds a variation from the end of the list', () => {
    const builder = renderBuilder();
    expect(precedes(named('Variation 3'), named(c.add))).toBe(true);
    fireEvent.click(named(c.add));
    expect(builder.onAdd).toHaveBeenCalledTimes(1);
  });

  it('renames in place, and Escape cancels back to Rename variation', async () => {
    const builder = renderBuilder({}, 'c3');
    const renameOf3 = () =>
      editsOf('Variation 3').getByRole('button', { name: c.renameShort });
    fireEvent.click(renameOf3());
    const field = screen.getByRole<HTMLInputElement>('textbox', {
      name: c.renameLabel,
    });
    expect(field.value).toBe('Variation 3');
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

  it('starts renaming one of two same-named variations from its own name (R-158)', async () => {
    const onRename = vi
      .fn<(variationId: string, name: string) => Promise<FieldOutcome>>()
      .mockResolvedValue({ ok: true });
    renderList({
      variations: [
        at('c1', { kind: 'eco', eco: 'B12' }),
        at('c5', { kind: 'eco', eco: 'B11' }),
      ],
      variationId: 'c1',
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
        refusal: 'variation.nameBlank',
      }),
    });
    fireEvent.click(
      editsOf('Variation 3').getByRole('button', { name: c.renameShort }),
    );
    fireEvent.click(named(c.renameSubmit));
    expect(await screen.findByText(MESSAGES.variation.nameBlank)).toBeDefined();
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
        'Delete variation London System? Its moves that no other variation uses are deleted with it.',
      ),
    ).toBeDefined();
    expect(document.activeElement).toBe(named(c.deleteCancel));
    fireEvent.click(named(c.deleteCancel));
    expect(builder.onDelete).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(deleteOf1());
    fireEvent.click(deleteOf1());
    const confirmation = within(
      screen.getByText(/^Delete variation London System\?/u).parentElement ??
        document.body,
    );
    fireEvent.click(
      confirmation.getByRole('button', { name: c.deleteConfirm }),
    );
    expect(builder.onDelete).toHaveBeenCalledWith('c1');
    expect(builder.onDelete).toHaveBeenCalledTimes(1);
  });

  it('disables every variation edit while saving', () => {
    renderBuilder({ disabled: true });
    expect(named(c.add)).toHaveProperty('disabled', true);
    for (const button of screen.getAllByRole('button', {
      name: new RegExp(`^(${c.renameShort}|${c.deleteShort})$`, 'u'),
    }))
      expect(button).toHaveProperty('disabled', true);
  });
});

/** Whether `a` comes before `b` in the document. */
function precedes(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}
