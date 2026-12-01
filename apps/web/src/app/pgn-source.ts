import { PGN_LIMITS } from '@mychess/chess';

// The PGN a player gives an import: a file chosen or text pasted, one of
// the two (repertoire import decision 10), and the byte limit the browser
// refuses it at before sending (R-66). Both import flows hold their source
// and check it through this; pgn-source-fields.tsx shows it.

/** What an import sends: a file or pasted text. */
export type Source = File | string;

/** The file chosen and the text pasted: only one of them is sent. */
export interface HeldSource {
  readonly file: File | null;
  readonly pasted: string;
}

/** Nothing chosen, nothing pasted. */
export const NO_SOURCE: HeldSource = { file: null, pasted: '' };

/** Holding `source` alone: a file clears the paste, a paste the file. */
export const holding = (source: Source | null): HeldSource =>
  typeof source === 'string'
    ? { file: null, pasted: source }
    : { file: source, pasted: '' };

/** The pasted text unless it is blank, else the file; null for neither. */
export const sourceOf = ({ file, pasted }: HeldSource): Source | null =>
  pasted.trim() === '' ? file : pasted;

/** The bytes `text` takes as UTF-8, as the server counts them (R-66). */
export const byteLength = (text: string): number =>
  new TextEncoder().encode(text).length;

/** A refusal to show: its catalogue key and the limit it names, if any. */
export interface LimitedMessage<K extends string = string> {
  readonly key: K;
  readonly limit?: number;
}

const TOO_LARGE = { key: 'pgn.tooLarge', limit: PGN_LIMITS.bytes } as const;

/** The refusal for `source` if it is over the byte limit, else null. */
export function sourceRefusal(source: Source): typeof TOO_LARGE | null {
  const bytes = typeof source === 'string' ? byteLength(source) : source.size;
  return bytes > PGN_LIMITS.bytes ? TOO_LARGE : null;
}

const BYTES_PER_MB = 1024 * 1024;

/** `key` with `limit` only when there is one. */
const limited = <K extends string>(
  key: K,
  limit: number | undefined,
): LimitedMessage<K> => (limit === undefined ? { key } : { key, limit });

/**
 * `key` with its limit as the text names it: the byte limit in MB. A limit
 * left out stays out.
 */
export const shown = <K extends string>({
  key,
  limit,
}: {
  readonly key: K;
  readonly limit?: number | undefined;
}): LimitedMessage<K> =>
  limited(
    key,
    key === TOO_LARGE.key && limit !== undefined ? limit / BYTES_PER_MB : limit,
  );
