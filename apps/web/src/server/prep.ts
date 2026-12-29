import 'server-only';
/**
 * The Prepare panel's rows (R-326, R-327): the opponent's found games
 * against the Player's side, by opening family, matched to the Player's
 * repertoires; or, with no games, the families those repertoires cover.
 * The browser sends only the side and how many games it found of each
 * ECO code and opening name, never the FIDE ID; the repertoires are the
 * session account's own and assigned ones, read here. Chess decides the
 * rows (prepFamilies, coveredFamilies); this names the Player's variations
 * and writes the flagged move, so the browser never loads the opening
 * table.
 */
import {
  coveredFamilies,
  lineText,
  prepFamilies,
  SIDES,
  START_NUMBERING,
  type FamilyScope,
  type PrepFamily,
  type PrepGame,
  type Side,
  type TrainingRepertoire,
  type VariationRef,
} from '@mychess/chess';
import { trainingSnapshot } from '@mychess/db';
import {
  BROADCAST_TEXT_MAX,
  FOUND_GAMES_LIMIT,
  type Account,
} from '@mychess/domain';
import { z } from 'zod';
import { getDb } from './db';
import { variationTitlesOf } from './variation-names';

/** Catalogue key of a request the panel would never send. */
const PREP_INVALID = 'fide.prep.invalid';

const text = z
  .string(PREP_INVALID)
  .max(BROADCAST_TEXT_MAX, PREP_INVALID)
  .nullable();

/** How many of the opponent's games have one ECO code and opening name. */
const gameCountSchema = z.object(
  {
    eco: text,
    opening: text,
    count: z
      .number(PREP_INVALID)
      .int(PREP_INVALID)
      .min(1, PREP_INVALID)
      .max(FOUND_GAMES_LIMIT, PREP_INVALID),
  },
  PREP_INVALID,
);

type PrepGameCount = z.infer<typeof gameCountSchema>;

/** The panel's request: the Player's side and the games' counts, at most a search's games. */
const prepInputSchema = z
  .object(
    {
      side: z.enum(SIDES, PREP_INVALID),
      games: z
        .array(gameCountSchema, PREP_INVALID)
        .max(FOUND_GAMES_LIMIT, PREP_INVALID),
    },
    PREP_INVALID,
  )
  .refine(
    ({ games }) =>
      games.reduce((sum, game) => sum + game.count, 0) <= FOUND_GAMES_LIMIT,
    PREP_INVALID,
  );

type PrepInput = z.infer<typeof prepInputSchema>;

/**
 * Why a family is flagged: no line after the opponent's move, written from
 * the start ("1. e4 c6"), or no repertoire of the side at all.
 */
export type PrepFlag =
  | { readonly kind: 'after'; readonly line: string }
  | { readonly kind: 'noRepertoire' };

/** One row of the Prepare panel, as the browser shows it. */
export interface PrepRow {
  /** The opening family; null for "Other". */
  readonly family: string | null;
  /** Of the opponent's games, from 0 to 1; null for a family the Player's repertoires cover (R-327). */
  readonly share: number | null;
  /** The ids the check's address carries (`ecoEntryId`). */
  readonly entries: readonly number[];
  /** The titles of the Player's variations that meet it, each once. */
  readonly lines: readonly string[];
  readonly flag: PrepFlag | null;
  /** The Player's own first move avoids it: it never arises. */
  readonly notMet: boolean;
  /** None of its games is in the opening table: nothing to match (#529). */
  readonly unmatched: boolean;
  readonly checkable: boolean;
  readonly ticked: boolean;
}

export type PrepRowsState =
  | {
      readonly kind: 'rows';
      readonly side: Side;
      /** From the opponent's games, or the Player's repertoires when none was found. */
      readonly source: 'games' | 'covered';
      readonly rows: readonly PrepRow[];
    }
  | { readonly kind: 'refused'; readonly refusal: typeof PREP_INVALID };

/** A variation's title by its repertoire and id, as on its page (R-158, R-216). */
function titlesOf(
  repertoires: readonly TrainingRepertoire[],
): (ref: VariationRef) => string | undefined {
  const titles = new Map<string, Readonly<Record<string, string>>>();
  const graphs = new Map(repertoires.map((r) => [r.id, r.graph]));
  return ({ repertoireId, variationId }) => {
    const graph = graphs.get(repertoireId);
    if (graph === undefined) return undefined;
    const known = titles.get(repertoireId) ?? variationTitlesOf(graph);
    titles.set(repertoireId, known);
    return known[variationId];
  };
}

/** A family's flag: no repertoire of the side, or its first game with no line. */
const flagOf = ({
  noRepertoire,
  noLine,
}: Pick<PrepFamily, 'noRepertoire' | 'noLine'>): PrepFlag | null => {
  if (noRepertoire) return { kind: 'noRepertoire' };
  if (noLine === null) return null;
  const moves = noLine.move.line.map((san) => ({ san, nags: [] }));
  return { kind: 'after', line: lineText(moves, START_NUMBERING) };
};

/** The parts every row has, from a family's scope. */
function scopeRow(
  scope: FamilyScope,
  titleOf: (ref: VariationRef) => string | undefined,
): Pick<PrepRow, 'family' | 'entries' | 'lines' | 'checkable' | 'ticked'> {
  const lines = scope.lines.flatMap((ref) => titleOf(ref) ?? []);
  return {
    family: scope.family,
    entries: scope.entries,
    lines: [...new Set(lines)],
    checkable: scope.checkable,
    ticked: scope.ticked,
  };
}

/** Each count of `games` as that many games. */
const gamesOf = (games: readonly PrepGameCount[]): PrepGame[] =>
  games.flatMap(({ eco, opening, count }) =>
    Array.from({ length: count }, () => ({ eco, opening })),
  );

/** The rows of `input` over `repertoires`: the opponent's families, or the Player's. */
function prepRowsOf(
  { side, games }: PrepInput,
  repertoires: readonly TrainingRepertoire[],
): PrepRowsState {
  const titleOf = titlesOf(repertoires);
  if (games.length === 0) {
    const rows = coveredFamilies(repertoires, side).map((family) => ({
      ...scopeRow(family, titleOf),
      share: null,
      flag: null,
      notMet: false,
      unmatched: false,
    }));
    return { kind: 'rows', side, source: 'covered', rows };
  }
  const rows = prepFamilies(gamesOf(games), repertoires, side).map(
    (family: PrepFamily) => ({
      ...scopeRow(family, titleOf),
      share: family.share,
      flag: flagOf(family),
      notMet: family.notMet,
      unmatched: family.unmatched,
    }),
  );
  return { kind: 'rows', side, source: 'games', rows };
}

/**
 * The Prepare panel's rows for the session `account`, from the browser's
 * `input`: parsed first (a refusal is a value), then matched against every
 * repertoire the account trains, own and assigned, as of `now`.
 */
export async function prepRows(
  account: Account,
  input: unknown,
  now: Date,
): Promise<PrepRowsState> {
  const parsed = prepInputSchema.safeParse(input);
  if (!parsed.success) return { kind: 'refused', refusal: PREP_INVALID };
  const snapshot = await trainingSnapshot(
    getDb(),
    account.id,
    { kind: 'all' },
    now,
  );
  const repertoires = (snapshot?.entries ?? []).map((e) => e.repertoire);
  return prepRowsOf(parsed.data, repertoires);
}
