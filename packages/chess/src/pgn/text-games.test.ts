import { describe, expect, it } from 'vitest';
import { readableGames, textChunks } from './text-games';

const GOOD_1 = '[Event "one"]\n\n1. e4 e5 *';
const GOOD_2 = '[Event "two"]\n\n1. d4 d5 *';
/** A tag pair that never closes: the tokenizer cannot read its chunk. */
const BAD = '[Event "bad"\n\n1. c4 *';

describe('textChunks', () => {
  it('has no chunks for empty or blank text', () => {
    expect(textChunks('')).toEqual([]);
    expect(textChunks('  \n\n ')).toEqual([]);
  });

  it('reads each chunk into its games, in file order', () => {
    const chunks = textChunks(`${GOOD_1}\n\n${GOOD_2}\n`);
    expect(chunks).toHaveLength(2);
    const events = chunks.map((c) =>
      c.games.ok ? c.games.value.map((g) => g.headers['Event']) : null,
    );
    expect(events).toEqual([['one'], ['two']]);
    expect(chunks[0]?.text).toContain('[Event "one"]');
    expect(chunks[0]?.text).not.toContain('two');
  });

  it('keeps an unreadable chunk with its reason between the readable ones', () => {
    const chunks = textChunks(`${GOOD_1}\n\n${BAD}\n\n${GOOD_2}\n`);
    expect(chunks.map((c) => c.games.ok)).toEqual([true, false, true]);
    expect(chunks[1]?.games).toEqual({
      ok: false,
      refusal: { reason: 'pgn.unreadable' },
    });
    expect(chunks[1]?.text).toContain('c4');
  });

  it('gives a chunk that holds several games all of them', () => {
    // Without tag pairs nothing splits the chunks: the results do.
    const [chunk, ...rest] = textChunks('1. e4 *\n1. d4 *');
    expect(rest).toEqual([]);
    expect(chunk?.games.ok && chunk.games.value).toHaveLength(2);
  });
});

describe('readableGames', () => {
  it('lists the games of the readable chunks and drops the unreadable ones', () => {
    const games = readableGames(`${GOOD_1}\n\n${BAD}\n\n${GOOD_2}\n`);
    expect(games.map((g) => g.headers['Event'])).toEqual(['one', 'two']);
  });

  it('is empty when nothing is readable', () => {
    expect(readableGames(BAD)).toEqual([]);
    expect(readableGames('')).toEqual([]);
  });
});
