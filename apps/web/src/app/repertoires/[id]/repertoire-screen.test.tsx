import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import {
  addVariation,
  addMove,
  VARIATION_REFUSALS,
  variationOwnKeys,
  editComment,
  fenOf,
  moveKey,
  ok,
  refuse,
  removeVariation,
  removeMove,
  setMarks,
  START_KEY,
  type RepertoireGraph,
} from '@mychess/chess';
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
import {
  allVariations,
  variationRows,
  openVariation,
} from '../../../../test/variation-list';
import { outOfOrder } from '../../../../test/dom-order';
import { graphOf, LONDON } from '../../../../test/fixtures/repertoires';
import { MESSAGES } from '../../../i18n/catalogue';
import {
  variationNamesOf,
  plainVariationTitle,
} from '../../../server/variation-names';
import type { NoteOutcome } from '../../repertoire-view';
import { learningOn, pageTraining } from '../../repertoire-view/test-training';
import type { EditOutcome } from './actions';
import {
  RepertoireScreen,
  type RepertoireScreenProps,
} from './repertoire-screen';

const ground = vi.hoisted(() => {
  const created: Config[] = [];
  return { created, set: vi.fn<(config: Config) => void>() };
});

vi.mock('@lichess-org/chessground', () => ({
  Chessground: (_element: HTMLElement, config: Config) => {
    ground.created.push(config);
    return {
      set: ground.set,
      setShapes: vi.fn(),
      selectSquare: vi.fn(),
      destroy: vi.fn(),
      state: { drawable: { current: undefined } },
    };
  },
}));

const server = vi.hoisted(() => ({
  saveNote: vi.fn<(input: unknown) => Promise<NoteOutcome>>(),
  edit: vi.fn<(input: unknown) => Promise<EditOutcome>>(),
  refresh: vi.fn<() => void>(),
}));

vi.mock('./actions', () => ({
  savePersonalNoteAction: server.saveNote,
  editRepertoireAction: server.edit,
  renameRepertoireAction: vi.fn(),
  deleteRepertoireAction: vi.fn(),
}));

vi.mock('./sharing-actions', () => ({ setSharesAction: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: server.refresh }),
}));

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const GRAPH = graphOf(LONDON);
const r = MESSAGES.repertoires;

/** The owner's training: 4 due, 9 to learn today, 64% learned. */
const TRAINING = pageTraining(
  { repertoireId: ID, counts: { due: 4 } },
  {
    counts: { notStarted: 5, skipped: 0, due: 4, learned: 16 },
    mastered: false,
  },
);

type Coaching = Partial<
  Pick<RepertoireScreenProps, 'coachNotes' | 'forkNotes' | 'training'>
>;

interface Opening {
  /** Stay on the variation list the page opens on (R-275). */
  readonly onList?: boolean;
  /** The variation the URL names (`?variation=`, after an import). */
  readonly variationId?: string;
}

/**
 * Renders the screen and, unless `onList` or the URL names a variation,
 * opens its first variation from the list as most tests are about a variation.
 */
function renderScreen(
  graph: RepertoireGraph = GRAPH,
  name = 'Londono sistema',
  coaching: Coaching = {},
  { onList = false, variationId }: Opening = {},
) {
  mountScreen(graph, name, coaching, variationId ?? null);
  const opens = !onList && variationId === undefined;
  if (opens && graph.variations.length > 0) openVariation();
}

function mountScreen(
  graph: RepertoireGraph,
  name: string,
  coaching: Coaching,
  variationId: string | null,
) {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <RepertoireScreen
        repertoire={{ id: ID, name, side: graph.side, version: 3 }}
        graph={graph}
        notes={{}}
        names={variationNamesOf(graph)}
        variationId={variationId}
        coachNotes={coaching.coachNotes ?? []}
        forkNotes={coaching.forkNotes ?? []}
        training={coaching.training ?? null}
      />
    </NextIntlClientProvider>,
  );
}

const current = () =>
  document.querySelector('[aria-current="true"][aria-label]')?.textContent;

/** Plays a move on the (mocked) board, as chessground reports it. */
function boardMove(orig: Key, dest: Key): void {
  act(() => {
    ground.created.at(-1)?.movable?.events?.after?.(orig, dest, {
      premove: false,
    });
  });
}

beforeEach(() => {
  ground.created.length = 0;
  ground.set.mockReset();
  server.saveNote.mockReset().mockResolvedValue({ ok: true });
  server.refresh.mockReset();
  server.edit.mockReset();
});

describe('RepertoireScreen: browsing', () => {
  it('names the board after the repertoire and the variation', () => {
    renderScreen();
    const title = plainVariationTitle(GRAPH);
    // The variations are named in English (R-180), where the two London
    // variations' openings differ, so neither is told apart (R-158).
    expect(title(must(GRAPH.variations[1]))).not.toBe(
      title(must(GRAPH.variations[0])),
    );
    expect(
      screen.getByRole('application', {
        name: `Chess board, Londono sistema, ${title(must(GRAPH.variations[0]))}`,
      }),
    ).toBeDefined();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Londono sistema' }),
    ).toBeDefined();
  });

  it('starts at the variation root with the intro, back disabled', () => {
    renderScreen();
    expect(screen.getByText('The London')).toBeDefined();
    expect(screen.getByRole('button', { name: r.nav.back })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByRole('button', { name: r.nav.start })).toHaveProperty(
      'disabled',
      true,
    );
    expect(current()).toBeUndefined();
  });

  it('steps forward along the main line and back', () => {
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(current()).toBe('d5');
    fireEvent.click(screen.getByRole('button', { name: r.nav.back }));
    expect(current()).toBe('d4');
    expect(screen.getByText('Solid')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: r.nav.start }));
    expect(current()).toBeUndefined();
  });

  it('shows the coaches’ notes on the current move only (R-107)', () => {
    renderScreen(GRAPH, 'Londono sistema', {
      coachNotes: [
        {
          coachId: 'c-1',
          coachName: 'Rimantas',
          moveKey: moveKey(START_KEY, 'd4'),
          text: 'Pirmiausia Bf4',
        },
      ],
    });
    expect(screen.queryByText('Pirmiausia Bf4')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(
      screen.getByRole('list', { name: MESSAGES.coachNote.list }).textContent,
    ).toBe('Coach note from RimantasPirmiausia Bf4');
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(screen.queryByText('Pirmiausia Bf4')).toBeNull();
  });

  it('shows the notes a fork kept from its coach, read-only, before any sharing coach’s (R-43, R-47)', () => {
    renderScreen(GRAPH, 'Londono sistema', {
      forkNotes: [
        {
          moveKey: moveKey(START_KEY, 'd4'),
          text: 'Visada Bf4',
          coachName: 'Jonas',
        },
      ],
      coachNotes: [
        {
          coachId: 'c-1',
          coachName: 'Rimantas',
          moveKey: moveKey(START_KEY, 'd4'),
          text: 'Pirmiausia Bf4',
        },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    const notes = screen.getByRole('list', { name: MESSAGES.coachNote.list });
    expect(
      [...notes.querySelectorAll('li')].map((li) => li.textContent),
    ).toEqual([
      'Coach note from JonasVisada Bf4',
      'Coach note from RimantasPirmiausia Bf4',
    ]);
    expect(notes.querySelector('textarea')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(screen.queryByText('Visada Bf4')).toBeNull();
    // The move list marks the kept note with a pen; a sharing coach's
    // note is not marked on the owner's list.
    expect(
      screen
        .getByRole('button', {
          name: `1. d4, ${r.moves.hasComment}, ${r.moves.hasKeptCoachNote}`,
        })
        .querySelector('[data-note="kept"]'),
    ).not.toBeNull();
  });

  it('leads back to Repertoires and to its Repertoire screen, with none of its actions on the page (R-226)', () => {
    renderScreen();
    expect(
      screen
        .getByRole('link', { name: 'Back to Repertoires' })
        .getAttribute('href'),
    ).toBe('/repertoires');
    expect(
      screen.getByRole('link', { name: r.more }).getAttribute('href'),
    ).toBe(`/repertoires/${ID}/manage`);
    for (const name of [r.manage.rename, r.manage.delete])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('link', { name: r.manage.download })).toBeNull();
    expect(
      screen.queryByRole('heading', { name: MESSAGES.share.title }),
    ).toBeNull();
  });

  it('sums it up first in the panel, with Review and no Learn today, leaving one row above the board (sign-off, R-272)', () => {
    renderScreen(GRAPH, 'Londono sistema', {
      training: TRAINING,
    });
    const scroller = document.querySelector<HTMLElement>(
      '[data-panel-scroller]',
    );
    if (scroller === null) throw new Error('no panel');
    const panel = within(scroller);
    const learned = panel.getByText('64% learned');
    expect(scroller.firstElementChild?.contains(learned)).toBe(true);
    expect(
      panel.getByRole('link', { name: 'Review 4' }).getAttribute('href'),
    ).toBe(`/training?mode=review&r=${ID}`);
    expect(panel.queryByRole('link', { name: /today/u })).toBeNull();
    expect(
      within(screen.getByRole('banner')).queryByText(/learned/u),
    ).toBeNull();
    // The builder has no summary row (spec, Builder).
    fireEvent.click(screen.getByRole('switch', { name: r.mode.build }));
    expect(screen.queryByText('64% learned')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Review 4' })).toBeNull();
  });

  it('has one filled button in a variation, Review; Learn variation is tonal (R-264, R-275)', () => {
    renderScreen(GRAPH, 'Londono sistema', {
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 4 },
          learnStates: { c1: ok({ kind: 'start', count: 9 }) },
        },
        TRAINING.standing,
      ),
    });
    const filled = [
      ...screen.getAllByRole('link'),
      ...screen.getAllByRole('button'),
    ].filter((control) =>
      control.className.split(/\s+/u).includes('bg-accent'),
    );
    expect(filled.map((control) => control.textContent)).toEqual(['Review 4']);
    // Both copies of Learn variation, the bar's and the phone's, are tonal.
    const learn = screen.getAllByRole('link', { name: 'Learn variation (9)' });
    expect(learn).toHaveLength(2);
    for (const link of learn)
      expect(link.className.split(/\s+/u)).toContain('bg-accent-subtle');
  });

  it('places its panel: the summary, the variation, the moves, Learn variation below lg, then the coaches’ notes on the move', () => {
    renderScreen(GRAPH, 'Londono sistema', {
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 4 },
          learnStates: { c1: ok({ kind: 'start', count: 9 }) },
        },
        TRAINING.standing,
      ),
      coachNotes: [
        {
          coachId: 'c-1',
          coachName: 'Rimantas',
          moveKey: moveKey(START_KEY, 'd4'),
          text: 'Pirmiausia Bf4',
        },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(
      outOfOrder([
        screen.getByText('64% learned'),
        screen.getByRole('heading', { level: 2, name: /^Ch 1\/2 · / }),
        screen.getByRole('button', { name: `1. d4, ${r.moves.hasComment}` }),
        // The bar's copy first, then the one under the move list.
        screen.getAllByRole('link', { name: 'Learn variation (9)' })[1] ??
          document.body,
        screen.getByRole('list', { name: MESSAGES.coachNote.list }),
      ]),
    ).toEqual([]);
  });

  it('has no summary row in an empty repertoire (spec, Empty repertoire)', () => {
    renderScreen({ side: 'white', variations: [], moves: [] }, 'Tuščias', {
      training: TRAINING,
    });
    expect(screen.queryByText(/learned/u)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Review 4' })).toBeNull();
  });

  it('shows each variation’s progress in the variation list and the open variation’s head while browsing, not in the builder (R-275)', () => {
    const [first, second] = GRAPH.variations.map((c) => c.id);
    renderScreen(
      GRAPH,
      'Londono sistema',
      {
        training: pageTraining({ repertoireId: ID }, undefined, {
          [first ?? '']: {
            counts: { notStarted: 0, skipped: 0, due: 3, learned: 7 },
            mastered: false,
          },
          [second ?? '']: {
            counts: { notStarted: 4, skipped: 0, due: 0, learned: 0 },
            mastered: false,
          },
        }),
      },
      { onList: true },
    );
    expect(screen.getByText('70% learned · 3 due')).toBeDefined();
    expect(screen.getByText('New · 4 moves')).toBeDefined();
    openVariation(0);
    expect(screen.getByText('70% learned · 3 due')).toBeDefined();
    expect(screen.queryByText('New · 4 moves')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: r.mode.build }));
    expect(screen.queryByText('70% learned · 3 due')).toBeNull();
    allVariations();
    expect(variationRows()).toHaveLength(2);
    expect(screen.queryByText('New · 4 moves')).toBeNull();
  });

  it('says the day’s limit once, in the summary, not on a variation row refused for it (R-269, R-275)', () => {
    const [first = '', second = ''] = GRAPH.variations.map((c) => c.id);
    // The first variation learned and today's one variation started.
    const learning = learningOn(GRAPH, {
      tracked: variationOwnKeys(GRAPH, first),
      started: 1,
    });
    expect(learning.learnStates).toEqual({
      [first]: refuse(VARIATION_REFUSALS.nothingNew),
      [second]: refuse(VARIATION_REFUSALS.noneLeftToday),
    });
    renderScreen(
      GRAPH,
      'Londono sistema',
      {
        training: pageTraining({
          repertoireId: ID,
          counts: { due: 2 },
          learning,
        }),
      },
      { onList: true },
    );
    const limitWords = MESSAGES.training.variation.noneLeftToday;
    const row = variationRows()[1];
    if (row === undefined) throw new Error('no second row');
    // The refused row: its standing only, no note of the day's limit.
    expect(row.textContent).not.toContain(limitWords);
    const described = (row.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '');
    expect(described.join(' ')).not.toContain(limitWords);
    // The summary's one limit line: its desktop line and its phone sentence.
    const list = screen.getByRole('list', { name: r.variations.title });
    const short = screen.getAllByText(new RegExp(`^${limitWords}\\.`, 'u'));
    expect(short).toHaveLength(1);
    expect(list.contains(short[0] ?? null)).toBe(false);
    expect(
      screen.getAllByText(/Daily limit reached: 1 variation a day\./u),
    ).toHaveLength(1);
  });

  it('opens on the variation list with the first variation’s root on the board (R-275)', () => {
    renderScreen(GRAPH, 'Londono sistema', {}, { onList: true });
    expect(variationRows()).toHaveLength(2);
    expect(document.querySelector('[data-moves]')).toBeNull();
    expect(screen.queryByText('The London')).toBeNull();
    expect(screen.queryByRole('button', { name: r.nav.forward })).toBeNull();
    // No piece has a square to go to: the board takes no move.
    expect(ground.created.at(-1)?.movable?.dests?.size).toBe(0);
    ground.set.mockClear();
    openVariation();
    const dests = ground.set.mock.calls.at(-1)?.[0].movable?.dests;
    expect(dests?.size ?? 0).toBeGreaterThan(0);
  });

  it('opens the variation a link names in the variation view (an import, R-275)', () => {
    const second = must(GRAPH.variations[1]).id;
    renderScreen(GRAPH, 'Londono sistema', {}, { variationId: second });
    expect(
      screen.getByRole('heading', { level: 2, name: /^Ch 2\/2 · / }),
    ).toBeDefined();
    expect(document.querySelector('[data-moves]')).not.toBeNull();
    // Opening on it does not move focus off the page's start.
    expect(document.activeElement).toBe(document.body);
  });

  it('builds the same way: the list, then a variation, then its moves (R-275)', () => {
    renderScreen(GRAPH, 'Londono sistema', {}, { onList: true });
    fireEvent.click(screen.getByRole('switch', { name: r.mode.build }));
    expect(variationRows()).toHaveLength(2);
    expect(
      screen.getAllByRole('button', { name: r.variations.renameShort }),
    ).toHaveLength(2);
    expect(screen.queryByLabelText(MESSAGES.board.moveInput.label)).toBeNull();
    expect(
      screen.queryByRole('button', { name: MESSAGES.board.moveInput.type }),
    ).toBeNull();
    openVariation(1);
    expect(
      screen.getByRole('heading', { level: 2, name: /^Ch 2\/2 · / }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: MESSAGES.board.moveInput.type }),
    ).toBeDefined();
  });

  it('goes to a move played on the board when the variation has it', () => {
    renderScreen();
    boardMove('d2', 'd4');
    expect(current()).toBe('d4');
    expect(ground.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ lastMove: ['d2', 'd4'] }),
    );
  });

  it('says a move is not in the variation and puts the piece back', () => {
    renderScreen();
    ground.set.mockClear();
    boardMove('e2', 'e4');
    expect(screen.getByText(r.board.notInRepertoire)).toBeDefined();
    expect(current()).toBeUndefined();
    expect(ground.set.mock.calls.map(([config]) => config.fen)).toContain(
      fenOf(START_KEY),
    );
  });

  it('has no typed-move field while browsing (R-240)', () => {
    renderScreen();
    expect(screen.queryByLabelText(MESSAGES.board.moveInput.label)).toBeNull();
  });

  it('plays a typed move in Edit, behind Type, and says when it is not a legal one (R-240, R-279)', () => {
    renderScreen();
    fireEvent.click(screen.getByRole('switch', { name: r.mode.build }));
    fireEvent.click(
      screen.getByRole('button', { name: MESSAGES.board.moveInput.type }),
    );
    const field = screen.getByLabelText<HTMLInputElement>(
      MESSAGES.board.moveInput.label,
    );
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'd4' } });
    fireEvent.submit(field);
    expect(current()).toBe('d4');
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: 'Ke2' } });
    fireEvent.submit(field);
    expect(screen.getByText(MESSAGES.board.moveInput.unknown)).toBeDefined();
    expect(field.value).toBe('Ke2');
  });

  it('opens another variation at its root', () => {
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    allVariations();
    openVariation(1);
    expect(
      screen.getByRole('heading', { level: 2, name: /^Ch 2\/2 · / }),
    ).toBeDefined();
    expect(current()).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    expect(current()).toBe('Nf6');
  });

  it('asks which piece a pawn becomes, then goes to that move', () => {
    const root = '8/1P6/8/8/8/8/8/k6K w - -';
    const base: RepertoireGraph = {
      side: 'white',
      variations: [
        {
          id: 'c1',
          rootKey: root,
          intro: null,
          nameSource: { kind: 'custom', name: 'Pėstininkas' },
        },
      ],
      moves: [],
    };
    const added = addMove(base, 'c1', root, 'b8=Q');
    if (!added.ok) throw new Error('no move');
    renderScreen(added.value);
    boardMove('b7', 'b8');
    fireEvent.click(
      screen.getByRole('button', { name: MESSAGES.board.promotion.q }),
    );
    expect(current()).toBe('b8=Q');
  });

  it('saves a personal note on the current move and keeps it', async () => {
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    fireEvent.click(screen.getByRole('button', { name: r.note.label }));
    fireEvent.change(screen.getByLabelText(r.note.label), {
      target: { value: 'Mano planas' },
    });
    fireEvent.click(screen.getByRole('button', { name: r.note.save }));
    await screen.findByText(r.note.saved);
    expect(server.saveNote).toHaveBeenCalledWith({
      repertoireId: ID,
      moveKey: moveKey(START_KEY, 'd4'),
      text: 'Mano planas',
    });
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    fireEvent.click(screen.getByRole('button', { name: r.nav.back }));
    expect(screen.getByLabelText<HTMLTextAreaElement>(r.note.label).value).toBe(
      'Mano planas',
    );
    expect(
      screen.getByRole('button', {
        name: /1\. d4, has a comment, has my note/,
      }),
    ).toBeDefined();
  });
});

describe('RepertoireScreen: an empty repertoire', () => {
  it('invites the first move or a PGN, with no variations to choose', async () => {
    renderScreen({ side: 'black', variations: [], moves: [] }, 'Taimanovas');
    const empty = screen.getByText(r.panel.emptyBuild).parentElement;
    if (empty === null) throw new Error('no empty state');
    // The same words as the header's "Add from PGN": one action, one name.
    expect(
      within(empty)
        .getByRole('link', { name: r.manage.importInto })
        .getAttribute('href'),
    ).toBe(`/repertoires/import?i=${ID}`);
    expect(
      screen.getByRole('application', { name: 'Chess board, Taimanovas' }),
    ).toBeDefined();
    expect(
      screen.queryByRole('button', { name: /Variation [0-9]+ of/ }),
    ).toBeNull();
    await waitFor(() => {
      expect(ground.created.at(-1)?.orientation).toBe('black');
    });
  });
});

/** What the action answers for an edit that `result` decided. */
function savedAs(
  result: { ok: true; value: RepertoireGraph } | { ok: false },
  version = 4,
): EditOutcome {
  if (!result.ok) throw new Error('refused');
  return {
    ok: true,
    graph: result.value,
    version,
    names: variationNamesOf(result.value),
  };
}

const b = r.builder;
const modeSwitch = () => screen.getByRole('switch', { name: r.mode.build });
const named = (name: string | RegExp) => screen.getByRole('button', { name });

function building(graph: RepertoireGraph = GRAPH): void {
  renderScreen(graph);
  if (modeSwitch().getAttribute('aria-checked') === 'false')
    fireEvent.click(modeSwitch());
}

/** A press on the (mocked) board, as chessground reports it. */
function press(square: Key): void {
  act(() => {
    ground.created.at(-1)?.events?.select?.(square);
  });
}

describe('RepertoireScreen: builder mode', () => {
  it('switches between browsing and building', () => {
    renderScreen();
    expect(modeSwitch().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('button', { name: b.draw })).toBeNull();
    fireEvent.click(modeSwitch());
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    expect(named(b.draw)).toBeDefined();
  });

  it('names no move nor opening in the bar, in Edit or browsing (R-275)', () => {
    building();
    fireEvent.click(screen.getByRole('button', { name: r.nav.forward }));
    const row = () => {
      const found = document.querySelector('[data-board-row]');
      return within(found instanceof HTMLElement ? found : document.body);
    };
    expect(row().queryByText('1. d4')).toBeNull();
    expect(row().queryByText(/^A40 · /u)).toBeNull();
    fireEvent.click(modeSwitch());
    expect(row().queryByText('1. d4')).toBeNull();
    expect(row().queryByText(/^A40 · /u)).toBeNull();
  });

  it('keeps the desktop bar its Edit height on the variation list, which has no builder row, so the board does not resize (R-275)', () => {
    building();
    const main = screen.getByRole('main');
    expect(main.hasAttribute('data-building')).toBe(true);
    expect(main.hasAttribute('data-builder')).toBe(true);
    allVariations();
    expect(main.hasAttribute('data-building')).toBe(true);
    expect(main.hasAttribute('data-builder')).toBe(false);
    expect(document.querySelector('[data-builder-room]')).not.toBeNull();
    fireEvent.click(modeSwitch());
    expect(main.hasAttribute('data-building')).toBe(false);
    expect(document.querySelector('[data-builder-room]')).toBeNull();
  });

  it('saves a move the variation does not have, from the current position', async () => {
    const afterD4 = must(GRAPH.moves[0]).to;
    server.edit.mockResolvedValue(savedAs(addMove(GRAPH, 'c1', afterD4, 'e5')));
    building();
    fireEvent.click(named(r.nav.forward));
    ground.set.mockClear();
    boardMove('e7', 'e5');
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: { kind: 'addMove', variationId: 'c1', from: afterD4, san: 'e5' },
    });
    expect(ground.set.mock.calls.map(([config]) => config.fen)).not.toContain(
      fenOf(afterD4),
    );
    await waitFor(() => {
      expect(current()).toBe('e5');
    });
  });

  it('disables the typed-move field while a move saves, not before or after', async () => {
    const afterD4 = must(GRAPH.moves[0]).to;
    server.edit.mockResolvedValue(savedAs(addMove(GRAPH, 'c1', afterD4, 'e5')));
    building();
    const field = screen.getByLabelText<HTMLInputElement>(
      MESSAGES.board.moveInput.label,
    );
    expect(field.disabled).toBe(false);
    fireEvent.click(named(r.nav.forward));
    boardMove('e7', 'e5');
    expect(field.disabled).toBe(true);
    await waitFor(() => {
      expect(field.disabled).toBe(false);
    });
  });

  it('goes to a move the variation already has without saving', () => {
    building();
    boardMove('d2', 'd4');
    expect(current()).toBe('d4');
    expect(server.edit).not.toHaveBeenCalled();
  });

  it('shows a refusal in words and puts the piece back', async () => {
    server.edit.mockResolvedValue({
      ok: false,
      refusal: 'repertoire.secondAnswer',
    });
    building();
    ground.set.mockClear();
    boardMove('e2', 'e4');
    expect(
      await screen.findByText(MESSAGES.repertoire.secondAnswer),
    ).toBeDefined();
    // The snap-back is the board's passive effect on the reset revision: it
    // runs after the commit that shows the refusal, so it is waited for.
    await waitFor(() => {
      expect(ground.set.mock.calls.map(([config]) => config.fen)).toContain(
        fenOf(START_KEY),
      );
    });
    expect(current()).toBeUndefined();
  });

  it('says the move limit with its number and puts the piece back (R-162)', async () => {
    server.edit.mockResolvedValue({
      ok: false,
      refusal: 'repertoire.tooManyMoves',
      limit: 5000,
    });
    building();
    ground.set.mockClear();
    boardMove('e2', 'e4');
    expect(
      await screen.findByText(/^A repertoire can hold up to 5,000 moves\.$/),
    ).toBeDefined();
    await waitFor(() => {
      expect(ground.set.mock.calls.map(([config]) => config.fen)).toContain(
        fenOf(START_KEY),
      );
    });
  });

  it('offers Reload and stops editing when the repertoire changed elsewhere', async () => {
    server.edit.mockResolvedValue({ ok: false, refusal: 'repertoire.stale' });
    building();
    boardMove('e2', 'e4');
    expect(
      await screen.findByRole('button', { name: r.stale.reload }),
    ).toBeDefined();
    fireEvent.click(named(r.nav.forward));
    expect(named(b.remove)).toHaveProperty('disabled', true);
  });

  it('removes the current move after the confirmation and says so', async () => {
    server.edit.mockResolvedValue(
      savedAs(removeMove(GRAPH, 'c1', START_KEY, 'd4')),
    );
    building();
    fireEvent.click(named(r.nav.forward));
    fireEvent.click(named(b.remove));
    expect(screen.getByText(/Remove 1\. d4 and the 8/)).toBeDefined();
    fireEvent.click(named(b.removeSubmit));
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: { kind: 'removeMove', variationId: 'c1', from: START_KEY, san: 'd4' },
    });
    expect(await screen.findByText(b.removeDone)).toBeDefined();
    expect(current()).toBeUndefined();
  });

  it('draws an arrow by tapping two squares in draw mode, marking the first', async () => {
    const marks = {
      arrows: [
        { from: 'c1', to: 'f4', color: 'G' },
        { from: 'e2', to: 'e4', color: 'R' },
      ],
      circles: [],
    } as const;
    server.edit.mockResolvedValue(
      savedAs(setMarks(GRAPH, 'c1', { from: START_KEY, san: 'd4' }, marks)),
    );
    building();
    fireEvent.click(named(r.nav.forward));
    fireEvent.click(named(b.draw));
    fireEvent.click(named(r.colors.R));
    press('e2');
    expect(ground.set).toHaveBeenLastCalledWith({
      highlight: { custom: new Map([['e2', 'selected']]) },
    });
    expect(screen.getByText('From e2')).toBeDefined();
    press('e4');
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: {
        kind: 'setMarks',
        variationId: 'c1',
        from: START_KEY,
        san: 'd4',
        marks,
      },
    });
    expect(await screen.findByText('Arrow e2 to e4, red, added')).toBeDefined();
  });

  it('takes no board move in draw mode, and Done leaves it', () => {
    building();
    fireEvent.click(named(r.nav.forward));
    fireEvent.click(named(b.draw));
    const picking = ground.set.mock.calls
      .map(([config]) => config)
      .filter((config) => config.draggable?.enabled === false)
      .at(-1);
    expect(picking?.movable?.dests).toEqual(new Map());
    expect(picking?.selectable).toEqual({ enabled: false });
    fireEvent.click(named(b.drawDone));
    expect(named(b.draw)).toBeDefined();
  });

  it('saves the comment through the action', async () => {
    server.edit.mockResolvedValue(
      savedAs(editComment(GRAPH, moveKey(START_KEY, 'd4'), 'Tvirta')),
    );
    building();
    fireEvent.click(named(r.nav.forward));
    fireEvent.change(screen.getByRole('textbox', { name: b.commentLabel }), {
      target: { value: 'Tvirta' },
    });
    fireEvent.click(named(b.commentSave));
    expect(await screen.findByText(b.commentSaved)).toBeDefined();
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: {
        kind: 'editComment',
        moveKey: moveKey(START_KEY, 'd4'),
        comment: 'Tvirta',
      },
    });
  });

  it('adds a variation and opens it', async () => {
    server.edit.mockResolvedValue({
      ok: true,
      graph: addVariation(GRAPH, START_KEY).graph,
      version: 4,
      names: variationNamesOf(GRAPH),
    });
    building();
    allVariations();
    fireEvent.click(named(r.variations.add));
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: { kind: 'addVariation' },
    });
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: /^Ch 3\/3 · /,
    });
    expect(screen.getByText(b.playFirst)).toBeDefined();
    // Add variation went with the list: focus lands on the new variation.
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
  });
});

describe('RepertoireScreen: deleting the last variation from the list', () => {
  it('shows the first-move builder and puts focus on it, not on the page', async () => {
    const one = graphOf('1. d4 *');
    server.edit.mockResolvedValue(savedAs(removeVariation(one, 'c1')));
    renderScreen(one, 'Vienas', {}, { onList: true });
    fireEvent.click(modeSwitch());
    fireEvent.click(named(r.variations.deleteShort));
    const confirmation = within(
      screen.getByText(/^Delete variation /u).parentElement ?? document.body,
    );
    fireEvent.click(
      confirmation.getByRole('button', { name: r.variations.deleteConfirm }),
    );
    const empty = await screen.findByText(r.panel.emptyBuild);
    await waitFor(() => {
      expect(document.activeElement?.contains(empty)).toBe(true);
    });
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('RepertoireScreen: the first move of an empty repertoire (R-111)', () => {
  it('starts variation one with the first move, in one save', async () => {
    const empty: RepertoireGraph = { side: 'white', variations: [], moves: [] };
    const started = addVariation(empty, START_KEY).graph;
    server.edit.mockResolvedValue(
      savedAs(addMove(started, 'c1', START_KEY, 'd4'), 2),
    );
    renderScreen(empty, 'Naujas');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    boardMove('d2', 'd4');
    expect(server.edit).toHaveBeenCalledTimes(1);
    expect(server.edit).toHaveBeenCalledWith({
      repertoireId: ID,
      version: 3,
      op: { kind: 'addMove', variationId: null, from: START_KEY, san: 'd4' },
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: /^Ch 1\/1 · / }),
    ).toBeDefined();
    expect(current()).toBe('d4');
  });

  it('offers Add from PGN and the builder from browse mode, and nothing to train or download', () => {
    renderScreen({ side: 'white', variations: [], moves: [] }, 'Naujas');
    fireEvent.click(modeSwitch());
    const empty = screen.getByText(r.panel.emptyBrowse).parentElement;
    if (empty === null) throw new Error('no empty state');
    expect(
      within(empty)
        .getByRole('link', { name: r.manage.importInto })
        .getAttribute('href'),
    ).toBe(`/repertoires/import?i=${ID}`);
    expect(
      within(empty).getByRole('button', { name: r.mode.toBuild }).textContent,
    ).toBe('Start building');
    expect(screen.queryByText(/Learn variation/u)).toBeNull();
    expect(
      screen.queryByRole('button', { name: /^(Review|Learn) / }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: /^(Review|Learn) / })).toBeNull();
    expect(screen.queryByText(r.manage.download)).toBeNull();
    fireEvent.click(
      within(empty).getByRole('button', { name: r.mode.toBuild }),
    );
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
  });
});
