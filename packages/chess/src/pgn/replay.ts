import { Chess, type Move } from 'chess.js';
import { positionKey } from '../position-key';
import type { Marks } from '../repertoire/graph';
import { isNag } from '../repertoire/nags';
import type { Result } from '../result';
import { parseMarks, type CommentMarks } from './marks';
import type { MovetextToken } from './tokenize';

/** What PGN comments add to a move: arrows, circles (R-65) and prose (R-102). */
interface MoveComment extends Marks {
  readonly comment: string | null;
}

/**
 * A move as replayed in its game, with the arrows, circles and prose of its
 * PGN comments, its NAGs (R-175), and where it stands in the game's move tree.
 * `parent` is the index of the move it follows (null for a move from the
 * game's root), `moveNumber` the FEN full-move number it is played at, and
 * `uci` the move in coordinates.
 */
export interface ReplayedMove extends MoveComment {
  readonly from: string;
  readonly to: string;
  readonly san: string;
  readonly nags: readonly number[];
  readonly parent: number | null;
  readonly moveNumber: number;
  readonly uci: string;
}

/**
 * A game's movetext, replayed: its moves, and its intro, the prose of the
 * comments before its first move (R-66), or null when there is none.
 */
export interface ReplayedMovetext {
  intro: string | null;
  moves: ReplayedMove[];
}

/** Why a game's movetext cannot be replayed. */
export type ReplayRefusal =
  | { reason: 'pgn.illegalMove'; san: string }
  | { reason: 'pgn.unbalancedSideline' }
  | { reason: 'pgn.sidelineWithoutMove' };

/**
 * A branch of the movetext being read (the main line or a sideline): its
 * board, the position before its last move (where a nested sideline
 * branches from), that move's index in the replayed moves and the index of
 * the move it follows (where a nested sideline's moves hang from), the
 * index the branch's first move follows (`base`), and the comment
 * waiting for the branch's first move.
 */
interface Branch {
  board: Chess;
  key: string;
  fenBeforeLast: string | null;
  last: number | null;
  lastParent: number | null;
  base: number | null;
  pending: MoveComment;
}

const noMoveComment: MoveComment = { arrows: [], circles: [], comment: null };

const newBranch = (fen: string, base: number | null): Branch => ({
  board: new Chess(fen),
  key: positionKey(fen),
  fenBeforeLast: null,
  last: null,
  lastParent: null,
  base,
  pending: noMoveComment,
});

/** `kept` and `more` joined by a space; blank text adds nothing. */
const joinText = (kept: string | null, more: string): string | null =>
  more === '' ? kept : kept === null ? more : `${kept} ${more}`;

/** `target` with a comment's marks and prose added. */
const withComment = <T extends MoveComment>(
  target: T,
  add: CommentMarks,
): T => ({
  ...target,
  arrows: [...target.arrows, ...add.arrows],
  circles: [...target.circles, ...add.circles],
  comment: joinText(target.comment, add.text),
});

function tryMove(board: Chess, san: string): Move | null {
  try {
    return board.move(san);
  } catch {
    return null;
  }
}

/**
 * Replays movetext, following every sideline: `(` opens a branch from the
 * position before the current branch's last move, `)` resumes the
 * enclosing branch. The marks and prose of a comment attach to the move it
 * follows, or to the branch's first move when it comes before it. Comments
 * before the game's first move are its intro instead; marks there have no
 * move and are dropped. A NAG attaches to the branch's last move, once; one
 * with no move before it in its branch, or outside `$1` to `$255`, is
 * dropped.
 */
class Replay {
  readonly moves: ReplayedMove[] = [];
  private readonly introParts: string[] = [];
  private branch: Branch;
  private readonly enclosing: Branch[] = [];

  constructor(rootFen: string) {
    this.branch = newBranch(rootFen, null);
  }

  apply(token: MovetextToken): ReplayRefusal | null {
    switch (token.kind) {
      case 'san':
        return this.play(token.san);
      case 'pgnComment':
        this.comment(parseMarks(token.text));
        return null;
      case 'nag':
        this.nag(token.nag);
        return null;
      case 'open':
        return this.open();
      case 'close':
        return this.close();
    }
  }

  finish(): ReplayRefusal | null {
    return this.enclosing.length > 0
      ? { reason: 'pgn.unbalancedSideline' }
      : null;
  }

  get intro(): string | null {
    return this.introParts.length > 0 ? this.introParts.join(' ') : null;
  }

  private comment(marks: CommentMarks): void {
    if (this.moves.length > 0) this.addComment(marks);
    else if (marks.text !== '') this.introParts.push(marks.text);
  }

  private nag(nag: number): void {
    const { last } = this.branch;
    const move = last === null ? undefined : this.moves[last];
    if (last === null || move === undefined || !isNag(nag)) return;
    if (!move.nags.includes(nag))
      this.moves[last] = { ...move, nags: [...move.nags, nag] };
  }

  /** Adds a comment to the branch's last move, or its first move to come. */
  private addComment(marks: CommentMarks): void {
    const { last } = this.branch;
    const move = last === null ? undefined : this.moves[last];
    if (last === null || move === undefined) {
      this.branch.pending = withComment(this.branch.pending, marks);
    } else {
      this.moves[last] = withComment(move, marks);
    }
  }

  private play(written: string): ReplayRefusal | null {
    const { board, key, last, base } = this.branch;
    const fen = board.fen();
    const moveNumber = board.moveNumber();
    const played = tryMove(board, written);
    if (played === null) return { reason: 'pgn.illegalMove', san: written };
    const parent = last ?? base;
    const to = positionKey(played.after);
    this.moves.push({
      from: key,
      to,
      san: played.san,
      nags: [],
      ...this.branch.pending,
      parent,
      moveNumber,
      uci: played.from + played.to + (played.promotion ?? ''),
    });
    this.branch.key = to;
    this.branch.pending = noMoveComment;
    this.branch.last = this.moves.length - 1;
    this.branch.fenBeforeLast = fen;
    this.branch.lastParent = parent;
    return null;
  }

  private open(): ReplayRefusal | null {
    const { fenBeforeLast: from, lastParent } = this.branch;
    if (from === null) return { reason: 'pgn.sidelineWithoutMove' };
    this.enclosing.push(this.branch);
    this.branch = newBranch(from, lastParent);
    return null;
  }

  private close(): ReplayRefusal | null {
    const outer = this.enclosing.pop();
    if (outer === undefined) return { reason: 'pgn.unbalancedSideline' };
    this.branch = outer;
    return null;
  }
}

/**
 * The main line of replayed moves: from the root, the first move with each
 * parent. A sideline's first move shares its parent with the main move it
 * replaces and comes after it, so the first is always the main one.
 */
export function mainLineMoves(moves: readonly ReplayedMove[]): ReplayedMove[] {
  const first = new Map<number | null, number>();
  for (const [index, move] of moves.entries()) {
    if (!first.has(move.parent)) first.set(move.parent, index);
  }
  const line: ReplayedMove[] = [];
  let at = first.get(null);
  while (at !== undefined) {
    const move = moves[at];
    if (move === undefined) return line;
    line.push(move);
    at = first.get(at);
  }
  return line;
}

/** The main line of replayed moves in SAN (see `mainLineMoves`). */
export const mainLine = (moves: readonly ReplayedMove[]): string[] =>
  mainLineMoves(moves).map((move) => move.san);

/** Replays one game's movetext from `rootFen`, which must be a valid FEN. */
export function replay(
  rootFen: string,
  body: readonly MovetextToken[],
): Result<ReplayedMovetext, ReplayRefusal> {
  const game = new Replay(rootFen);
  for (const token of body) {
    const refusal = game.apply(token);
    if (refusal !== null) return { ok: false, refusal };
  }
  const refusal = game.finish();
  return refusal === null
    ? { ok: true, value: { intro: game.intro, moves: game.moves } }
    : { ok: false, refusal };
}
