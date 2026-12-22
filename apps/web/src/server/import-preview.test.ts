// @vitest-environment node
import { importPgn, type RepertoireGraph } from '@mychess/chess';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmImport,
  previewImport,
  type ImportPreview,
  type PreviewOutcome,
} from './import-preview';
import { pgnWithMoves } from '../../test/fixtures/repertoires';

const NOW = new Date('2026-10-28T09:00:00Z');
const INTO = '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4';

const DB = { name: 'the db' };

const server = vi.hoisted(() => ({
  own: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  mayAdd: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  create: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  edit: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@mychess/db', () => ({
  countRateLimited: () => Promise.resolve({ ok: true }),
  createRepertoire: server.create,
  editRepertoire: server.edit,
  mayAddRepertoire: server.mayAdd,
}));
vi.mock('./db', () => ({ getDb: () => DB }));
vi.mock('./repertoires', () => ({ ownRepertoire: server.own }));

const ACCOUNT: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

const ADVANCE = '1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 *';
const CLASSICAL = '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 *';
const TWO_KNIGHTS = '1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 *';
/**
 * B12 by a move no named line follows, so English names it by the family's
 * line, "Caro-Kann Defense" (R-216), as it does WING's B10.
 */
const BISHOP = '1. e4 c6 2. d4 d5 3. Bd3 dxe4 4. Bxe4 Nf6 *';
/** B10, which English names "Caro-Kann Defense" as it does BISHOP's B12. */
const WING = '1. e4 c6 2. a3 d5 *';

/** The preview of `text`, or a thrown error with the refusal's reason. */
async function preview(text: string, into?: string): Promise<ImportPreview> {
  const outcome: PreviewOutcome = await previewImport(
    ACCOUNT,
    { text, side: 'black', into },
    NOW,
  );
  if (!outcome.ok) throw new Error(outcome.refusal.reason);
  return outcome.preview;
}

/** The variation titles a preview of `text` shows. */
const titles = async (
  text: string,
  into?: string,
): Promise<readonly string[]> => (await preview(text, into)).variations;

const graphOf = (text: string): RepertoireGraph => {
  const imported = importPgn(text, 'black');
  if (!imported.ok) throw new Error(imported.refusal.reason);
  return imported.value.graph;
};

/** The account's repertoire INTO holds the games of `text`. */
function ownsRepertoireOf(text: string): void {
  server.own.mockResolvedValue({
    ok: true,
    value: {
      repertoire: {
        id: INTO,
        ownerId: 'rokas',
        side: 'black',
        name: 'Karo-Kan',
        version: 3,
        createdAt: NOW,
        updatedAt: NOW,
      },
      graph: graphOf(text),
    },
  });
}

beforeEach(() => {
  server.own.mockReset();
  server.mayAdd.mockReset().mockResolvedValue({ ok: true, value: undefined });
});

describe('previewImport variation titles (R-158)', () => {
  const upload = [ADVANCE, CLASSICAL, TWO_KNIGHTS].join('\n\n');

  it('tells apart the variations a file brings that share a name', async () => {
    const shared = [BISHOP, CLASSICAL, WING].join('\n\n');
    expect(await titles(shared)).toEqual([
      'Caro-Kann Defense (B12, 3.\u00A0Bd3)',
      'Caro-Kann Defense: Classical Variation',
      'Caro-Kann Defense (B10, 2.\u00A0a3)',
    ]);
  });

  it('keeps them plain where their names tell them apart', async () => {
    expect(await titles(upload)).toEqual([
      'Caro-Kann Defense: Advance Variation, Short Variation',
      'Caro-Kann Defense: Classical Variation',
      'Caro-Kann Defense: Two Knights Attack, Mindeno Variation',
    ]);
  });

  it('titles a merge’s new variations as the merged repertoire names them', async () => {
    ownsRepertoireOf(BISHOP);
    // Alone, the 2. a3 line would be plain; beside the repertoire's
    // 3. Bd3 line it is told apart.
    expect(await titles(WING)).toEqual(['Caro-Kann Defense']);
    expect(await titles(WING, INTO)).toEqual([
      'Caro-Kann Defense (B10, 2.\u00A0a3)',
    ]);
  });
});

describe('previewImport target', () => {
  it('names no target for a new repertoire', async () => {
    const p = await preview(ADVANCE);
    expect(p.target).toBeNull();
    expect(p.refusal).toBeNull();
    expect(p.summary).toMatchObject({ variations: 1, moves: 8 });
  });

  it('names the repertoire merged into, at its version, with what the merge adds', async () => {
    ownsRepertoireOf(CLASSICAL);
    const p = await preview(ADVANCE, INTO);
    expect(p.target).toEqual({
      id: INTO,
      name: 'Karo-Kan',
      version: 3,
      added: { variations: 1, moves: 4, annotated: 0 },
    });
    expect(server.own).toHaveBeenCalledWith(ACCOUNT, INTO, 'edit');
  });

  it('keeps the target when nothing in the file can be added, and says why (R-115)', async () => {
    ownsRepertoireOf([ADVANCE, CLASSICAL].join('\n\n'));
    const p = await preview(ADVANCE, INTO);
    expect(p.refusal).toBe('pgn.nothingToAdd');
    expect(p.target?.added).toEqual({ variations: 0, moves: 0, annotated: 0 });
  });
});

describe('previewImport what the file holds', () => {
  it('suggests the name from the Event every game shares, for a merge too', async () => {
    const shared = [ADVANCE, CLASSICAL]
      .map((game) => `[Event "Karo-Kan"]\n\n${game}`)
      .join('\n\n');
    expect((await preview(shared)).suggestedName).toBe('Karo-Kan');
    ownsRepertoireOf(BISHOP);
    expect((await preview(shared, INTO)).suggestedName).toBe('Karo-Kan');
  });

  it('suggests the file name without its extension, cut to the name limit', async () => {
    const named = async (fileName: unknown): Promise<string> => {
      const outcome = await previewImport(
        ACCOUNT,
        { text: ADVANCE, side: 'black', fileName },
        NOW,
      );
      if (!outcome.ok) throw new Error(outcome.refusal.reason);
      return outcome.preview.suggestedName;
    };
    expect(await named('karo-kan.pgn')).toBe('karo-kan');
    expect(await named(`${'k'.repeat(100)}.pgn`)).toBe('k'.repeat(80));
    // Pasted text, or a file name that is not text: nothing to suggest.
    expect(await named(undefined)).toBe('');
    expect(await named(42)).toBe('');
  });
});

describe('previewImport renamed variations (R-159)', () => {
  /** The 3. Bd3 line, told apart at `move` from the 2. a3 line it gains. */
  const bishopRenamed = (move: string) => ({
    from: 'Caro-Kann Defense',
    to: `Caro-Kann Defense (B12, ${move})`,
  });

  it('lists an existing variation a merge gives a namesake, old title and new', async () => {
    ownsRepertoireOf(BISHOP);
    expect((await preview(WING, INTO)).renamed).toEqual([
      bishopRenamed('2.\u00A0d4'),
    ]);
  });

  it('leaves out the existing variations whose title stays', async () => {
    // The Classical keeps its own name; the 3. Bd3 line's move is where it
    // parts from every other variation, the Classical's 3. Nc3 included.
    ownsRepertoireOf([CLASSICAL, BISHOP].join('\n\n'));
    expect((await preview(WING, INTO)).renamed).toEqual([
      bishopRenamed('3.\u00A0Bd3'),
    ]);
  });
});

describe('previewImport within the repertoire limits (R-162)', () => {
  it('refuses a new repertoire when the account holds 50, before showing it', async () => {
    const atLimit = {
      ok: false,
      refusal: { reason: 'repertoire.limit', limit: 50 },
    };
    server.mayAdd.mockResolvedValue(atLimit);
    expect(
      await previewImport(ACCOUNT, { text: ADVANCE, side: 'black' }, NOW),
    ).toEqual(atLimit);
    expect(server.mayAdd).toHaveBeenCalledWith(DB, ACCOUNT);
  });

  // A 5,000-move file takes seconds to generate and import, longer with the
  // gate's projects in parallel (R-211).
  it(
    'refuses a new repertoire of more than 5,000 moves',
    { timeout: 120_000 },
    async () => {
      expect(
        await previewImport(
          ACCOUNT,
          { text: pgnWithMoves(5001), side: 'white' },
          NOW,
        ),
      ).toEqual({
        ok: false,
        refusal: { reason: 'repertoire.tooManyMoves', limit: 5000 },
      });
    },
  );

  it(
    'shows a new repertoire of exactly 5,000 moves',
    { timeout: 120_000 },
    async () => {
      const outcome = await previewImport(
        ACCOUNT,
        { text: pgnWithMoves(5000), side: 'white' },
        NOW,
      );
      expect(outcome.ok && outcome.preview.summary.moves).toBe(5000);
    },
  );
});

describe('previewImport added comments and NAGs (R-175, R-176)', () => {
  it('lists the comments and NAGs a file adds to the moves already there, and counts them on the target', async () => {
    ownsRepertoireOf(ADVANCE);
    const p = await preview(
      '1. e4 c6 2. d4 d5 3. e5 { Space } Bf5 $14 4. Nf3 e6 *',
      INTO,
    );
    expect(p.annotations).toEqual([
      { move: '3. e5', comment: 'Space' },
      { move: '3... Bf5 ⩲', comment: null },
    ]);
    expect(p.target?.added).toEqual({ variations: 0, moves: 0, annotated: 2 });
  });
});

describe('previewImport side check (#364, R-214)', () => {
  /** Black's one answer to each of White's first moves. */
  const BLACK_FILE = ['1. e4 c5 *', '1. d4 Nf6 *', '1. c4 e5 *']
    .map((moves) => `[Event "?"]\n\n${moves}\n`)
    .join('\n');

  const suggestedFor = async (side: 'white' | 'black', into?: string) => {
    const outcome = await previewImport(
      ACCOUNT,
      { text: BLACK_FILE, side, into },
      NOW,
    );
    if (!outcome.ok) throw new Error(outcome.refusal.reason);
    return outcome.preview.suggestedSide;
  };

  it('suggests Black for a Black repertoire previewed as White', async () => {
    expect(await suggestedFor('white')).toBe('black');
  });

  it('suggests nothing when the side fits', async () => {
    expect(await suggestedFor('black')).toBeNull();
  });

  it('checks the file alone when merging into a repertoire', async () => {
    ownsRepertoireOf(ADVANCE);
    expect(await suggestedFor('black', INTO)).toBeNull();
  });
});

describe('the games to import (R-324)', () => {
  /**
   * A line and a test of it that answers 3. e5 differently: imported, the
   * test's 3... c5 is a second answer to the line's 3... Bf5.
   */
  const TEST = '[Event "Test 1"]\n\n1. e4 c6 2. d4 d5 3. e5 c5 *';
  const FILE = [`[Event "Advance"]\n\n${ADVANCE}`, TEST].join('\n\n');

  const previewOf = async (selected?: unknown): Promise<PreviewOutcome> =>
    previewImport(ACCOUNT, { text: FILE, side: 'black', selected }, NOW);

  async function shown(selected?: unknown, into?: string) {
    const outcome = await previewImport(
      ACCOUNT,
      { text: FILE, side: 'black', selected, into },
      NOW,
    );
    if (!outcome.ok) throw new Error(outcome.refusal.reason);
    return outcome.preview;
  }

  it('leaves a test out by default, and its second answer with it', async () => {
    const p = await shown();
    expect(p.games.map((g) => [g.game, g.name, g.kind, g.selected])).toEqual([
      [1, 'Advance', 'line', true],
      [2, 'Test 1', 'test', false],
    ]);
    expect(p.summary).toMatchObject({ variations: 1, moves: 8 });
    expect(p.skipped).toEqual([]);
  });

  it('imports the games selected, with what they bring and leave out', async () => {
    const p = await shown([1, 2]);
    expect(p.games.every((g) => g.selected)).toBe(true);
    // The test is a variation of the moves it shares, up to 3. e5.
    expect(p.summary).toMatchObject({ variations: 2, moves: 8 });
    expect(p.skipped).toEqual([
      { game: 2, reason: 'pgn.secondAnswer', moveText: '3... c5' },
    ]);
    expect((await shown([2])).summary).toMatchObject({
      variations: 1,
      moves: 6,
    });
  });

  it('previews a selection of no game as nothing to import, every game listed', async () => {
    ownsRepertoireOf(CLASSICAL);
    for (const into of [undefined, INTO]) {
      const p = await shown([], into);
      expect(p.refusal).toBe('pgn.noGameSelected');
      expect(p.games.map((g) => g.selected)).toEqual([false, false]);
      expect(p.summary.variations).toBe(0);
      expect(p.variations).toEqual([]);
      expect(p.target).toBeNull();
      expect(p.suggestedSide).toBeNull();
      // The games' Events differ and pasted text has no file name.
      expect(p.suggestedName).toBe('');
    }
  });

  it.each([[[3]], [[0]], [[1.5]], [['1']], [[201]], ['all'], [1]])(
    'refuses a selection %j that names no game of the file',
    async (selected) => {
      expect(await previewOf(selected)).toEqual({
        ok: false,
        refusal: { reason: 'pgn.gameNotInFile' },
      });
    },
  );

  it('creates a new repertoire of the games selected only', async () => {
    server.create.mockResolvedValue({ ok: true, value: 'new-id' });
    const done = await confirmImport(
      ACCOUNT,
      {
        text: FILE,
        side: 'black',
        target: { kind: 'new', name: 'Karo-Kan' },
        selected: [2],
      },
      NOW,
    );
    expect(done).toEqual({ ok: true, id: 'new-id', variationId: 'c1' });
    const [, saved] = server.create.mock.lastCall ?? [];
    expect(saved).toMatchObject({ name: 'Karo-Kan', side: 'black' });
    expect(saved).toHaveProperty('graph.moves', graphOf(TEST).moves);
  });

  it('adds the default selection to an existing repertoire when none is sent', async () => {
    server.edit.mockResolvedValue({
      ok: true,
      value: { firstVariationId: 'c2' },
    });
    await confirmImport(
      ACCOUNT,
      {
        text: FILE,
        side: 'black',
        target: { kind: 'existing', id: INTO, version: 3 },
      },
      NOW,
    );
    const [, edit] = server.edit.mock.lastCall ?? [];
    expect(edit).toHaveProperty('change.imported.pgnGames', { c1: 1 });
  });

  it('refuses to import a selection of no game, and saves nothing', async () => {
    server.create.mockClear();
    expect(
      await confirmImport(
        ACCOUNT,
        {
          text: FILE,
          side: 'black',
          target: { kind: 'new', name: 'Karo-Kan' },
          selected: [],
        },
        NOW,
      ),
    ).toEqual({ ok: false, refusal: { reason: 'pgn.noGameSelected' } });
    expect(server.create).not.toHaveBeenCalled();
  });
});
