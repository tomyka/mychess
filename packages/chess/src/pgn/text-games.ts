/**
 * PGN text to its games, an unreadable one kept with its reason: the one
 * place that isolates the text into chunks, tokenizes each and splits it into
 * games. Isolating before tokenizing means text one chunk's tokenizer cannot
 * read costs only that chunk, never the rest of the text. The callers keep
 * their own policy on top (the repertoire import, My games, the side guess).
 */
import type { Result } from '../result';
import { chunks } from './chunks';
import { splitGames, type RawGame } from './split-games';
import { tokenize, type UnreadablePgn } from './tokenize';

/** Why a chunk of the text could not be read. */
interface UnreadableChunk {
  reason: UnreadablePgn['reason'];
}

/**
 * One chunk of the text: its own text, and the games it holds (usually one,
 * several when an export omits the result or the blank line between games,
 * none when it is only a result) or the reason it could not be read.
 */
export interface TextChunk {
  readonly text: string;
  readonly games: Result<readonly RawGame[], UnreadableChunk>;
}

function readChunk(text: string): TextChunk {
  const tokens = tokenize(text);
  if (!tokens.ok) {
    return {
      text,
      games: { ok: false, refusal: { reason: tokens.refusal.reason } },
    };
  }
  return { text, games: { ok: true, value: splitGames(tokens.value) } };
}

/** The text's chunks in file order; blank ones are left out. */
export function textChunks(text: string): TextChunk[] {
  return chunks(text)
    .filter((piece) => piece.trim() !== '')
    .map(readChunk);
}

/** The games of every readable chunk, in file order. */
export function readableGames(text: string): RawGame[] {
  return textChunks(text).flatMap((c) => (c.games.ok ? c.games.value : []));
}
