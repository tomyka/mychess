/**
 * Lenient PGN import into a repertoire (R-64): every valid game becomes a
 * variation of one position-keyed graph, and every game that cannot be used
 * is listed with its reason instead of refusing the file.
 *
 * Games are isolated before tokenizing, so text one game's tokenizer cannot
 * read costs only that game. The moves go through the repertoire's mutable
 * move store (`RepertoireMoves`), so hostile input stays linear (R-66), under
 * the repertoire's rules: one player answer per position across the
 * repertoire, and a move is stored once per position. Legality is the
 * replay's.
 */
import { DEFAULT_POSITION, validateFen } from 'chess.js';
import { positionKey } from '../position-key';
import type {
  Arrow,
  Variation,
  Circle,
  RepertoireGraph,
  Side,
} from '../repertoire/graph';
import { RepertoireMoves, type DraftMove } from '../repertoire/moves';
import { taxonomyNamed } from '../repertoire/naming';
import { variationWalks } from '../repertoire/walk';
import { ok, refuse, type Result } from '../result';
import {
  listGames,
  outsideFile,
  type FileGame,
  type GameSelection,
} from './game-list';
import { checkLimits, PGN_LIMITS } from './limits';
import { markKey } from './marks';
import { replay, type ReplayedMove, type ReplayedMovetext } from './replay';
import { secondAnswer, type ImportRefusal, type Skipped } from './skipped';
import type { PgnHeaders, RawGame } from './split-games';
import { textChunks } from './text-games';

export interface ImportedRepertoire {
  readonly graph: RepertoireGraph;
  readonly skipped: readonly Skipped[];
  /** Each variation's PGN game: its 1-based number among the file's games (R-64). */
  readonly pgnGames: Readonly<Record<string, number>>;
  /** The file's valid games, each marked as the import took it (R-324). */
  readonly games: readonly FileGame[];
}

/** A game that replayed: what becomes a variation. */
interface GoodGame extends ReplayedMovetext {
  game: number;
  headers: PgnHeaders;
  root: string;
}

type Replayed = Result<GoodGame, Skipped>;

/** The file's games; null stands for a chunk the tokenizer cannot read. */
function rawGames(text: string): (RawGame | null)[] {
  return textChunks(text).flatMap((chunk): (RawGame | null)[] =>
    chunk.games.ok ? [...chunk.games.value] : [null],
  );
}

const skipGame = (skipped: Skipped): Replayed => ({
  ok: false,
  refusal: skipped,
});

function replayRaw(raw: RawGame | null, game: number): Replayed {
  if (raw === null) return skipGame({ game, reason: 'pgn.unreadable' });
  const fen = raw.headers['FEN']?.trim() ?? DEFAULT_POSITION;
  if (!validateFen(fen).ok) return skipGame({ game, reason: 'pgn.invalidFen' });
  const movetext = replay(fen, raw.body);
  if (!movetext.ok) return skipGame({ game, ...movetext.refusal });
  if (movetext.value.moves.length === 0) {
    return skipGame({ game, reason: 'pgn.noMoves' });
  }
  const value = { game, headers: raw.headers, root: positionKey(fen) };
  return { ok: true, value: { ...value, ...movetext.value } };
}

/** Adds the marks a move lacks to `target`, by their `markKey` in `seen`. */
function addMarks<T extends Arrow | Circle>(
  seen: Set<string>,
  target: T[],
  values: readonly T[],
): void {
  for (const value of values) {
    const id = markKey(value);
    if (!seen.has(id)) {
      seen.add(id);
      target.push(value);
    }
  }
}

/**
 * A repertoire being built game by game. Its moves go through the
 * repertoire's own store (one move per position, one answer per position),
 * which keeps each move about as cheap however large the file.
 */
class RepertoireBuilder {
  private readonly variations: Variation[] = [];
  private readonly moves: RepertoireMoves;
  /** Each stored move's mark identities, so marks merge without repeats. */
  private readonly markKeys = new Map<DraftMove, Set<string>>();
  readonly skipped: Skipped[] = [];
  readonly pgnGames: Record<string, number> = {};

  readonly side: Side;

  constructor(side: Side) {
    this.side = side;
    this.moves = new RepertoireMoves(side);
  }

  /**
   * Adds a game as a variation. A second player answer is reported and left
   * out, with every move below it in the game (followed by the replay's
   * parent links, so a transposition elsewhere cannot let them in). A game
   * none of whose moves fit adds no variation.
   */
  addGame(game: GoodGame, name: string | null): void {
    const variation = this.newVariation(game, name);
    const dropped = new Set<number>();
    let kept = 0;
    for (const [index, move] of game.moves.entries()) {
      if (this.put(game.game, move, variation.id, dropped)) kept += 1;
      else dropped.add(index);
    }
    if (kept > 0) {
      this.variations.push(variation);
      this.pgnGames[variation.id] = game.game;
    }
  }

  freeze(): RepertoireGraph {
    const graph = {
      side: this.side,
      variations: this.variations,
      moves: this.moves.list(),
    };
    const walks = variationWalks(graph);
    const variations = this.variations.map((c) =>
      taxonomyNamed(c, walks(c.id).mainLine()),
    );
    return { ...graph, variations };
  }

  private newVariation(game: GoodGame, name: string | null): Variation {
    const number = this.variations.length + 1;
    return {
      id: `c${String(number)}`,
      rootKey: game.root,
      intro: game.intro,
      nameSource:
        name === null ? { kind: 'index', number } : { kind: 'header', name },
    };
  }

  /** Puts a move into the variation; false when it is left out. */
  private put(
    game: number,
    move: ReplayedMove,
    variationId: string,
    dropped: ReadonlySet<number>,
  ): boolean {
    if (move.parent !== null && dropped.has(move.parent)) return false;
    const put = this.moves.put(move, variationId);
    if (!put.ok) {
      this.skipped.push(secondAnswer(game, move.san, move.moveNumber));
      return false;
    }
    const seen = this.markKeys.get(put.value) ?? new Set<string>();
    this.markKeys.set(put.value, seen);
    addMarks(seen, put.value.arrows, move.arrows);
    addMarks(seen, put.value.circles, move.circles);
    put.value.comment ??= move.comment;
    if (put.value.nags.length === 0) put.value.nags = move.nags;
    return true;
  }
}

/**
 * Builds the selected games of `replayed` as a repertoire for `side`, after
 * `games`, the file's valid games as listed. An unselected game is left out
 * before any of its moves is put, so it claims no position and loses no
 * second answer (R-324); a game that could not be used is skipped whether
 * or not it would have been selected.
 */
function build(
  side: Side,
  replayed: readonly Replayed[],
  games: readonly FileGame[],
): ImportedRepertoire {
  const chosen = new Map(
    games.filter((g) => g.selected).map((g) => [g.game, g] as const),
  );
  const builder = new RepertoireBuilder(side);
  for (const result of replayed) {
    if (!result.ok) builder.skipped.push(result.refusal);
    else {
      const listed = chosen.get(result.value.game);
      if (listed !== undefined) builder.addGame(result.value, listed.name);
    }
  }
  return {
    graph: builder.freeze(),
    skipped: builder.skipped,
    pgnGames: builder.pgnGames,
    games,
  };
}

/**
 * The selection selects none of the file's valid games (R-324): with the
 * games to choose from and the games skipped, so a preview can still list
 * them.
 */
export interface NoGameSelected {
  readonly reason: 'pgn.noGameSelected';
  readonly games: readonly FileGame[];
  readonly skipped: readonly Skipped[];
}

/** Why a selection of the file's games is refused (R-324). */
export type SelectionRefusal =
  NoGameSelected | { readonly reason: 'pgn.gameNotInFile' };

/** The repertoire `replayed` builds for `side` with `selection`, or why not. */
function selectedRepertoire(
  side: Side,
  replayed: readonly Replayed[],
  selection: GameSelection,
): Result<ImportedRepertoire, ImportRefusal | SelectionRefusal> {
  const good = replayed.flatMap((r) => (r.ok ? [r.value] : []));
  if (good.length === 0) return refuse('pgn.noValidGames');
  const games = listGames(good, selection);
  const imported = build(side, replayed, games);
  if (imported.graph.variations.length > 0) return ok(imported);
  const skipped = imported.skipped;
  return refuse('pgn.noGameSelected', { games, skipped });
}

/**
 * Imports untrusted PGN text as a repertoire for `side`: one variation per
 * valid game `selection` takes (all by default), moves merged by position
 * across variations, with arrows, circles and each variation's intro kept.
 * Games and moves that cannot be used are listed in `skipped`, and the
 * file's valid games in `games`. The file is refused over the upload limits
 * or when no game is usable; the selection when it names a game the file
 * does not have or takes none of its valid games.
 */
export function importPgn(
  text: string,
  side: Side,
  selection: GameSelection = 'all',
): Result<ImportedRepertoire, ImportRefusal | SelectionRefusal> {
  const limits = checkLimits(text);
  if (!limits.ok) return limits;
  const games = rawGames(text);
  if (games.length > PGN_LIMITS.games) {
    return refuse('pgn.tooManyGames', { limit: PGN_LIMITS.games });
  }
  if (outsideFile(selection, games.length)) return refuse('pgn.gameNotInFile');
  const replayed = games.map((raw, i) => replayRaw(raw, i + 1));
  return selectedRepertoire(side, replayed, selection);
}
