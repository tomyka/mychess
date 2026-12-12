// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { jsonObjectStream } from './json-stream';

async function* counted(
  count: number,
  pulled: { n: number },
  item: (n: number) => unknown = (n) => ({ n }),
): AsyncGenerator {
  for (let n = 0; n < count; n += 1) {
    pulled.n = n + 1;
    yield await Promise.resolve(item(n));
  }
}

async function text(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

describe('jsonObjectStream', () => {
  it('writes the same JSON as JSON.stringify, with async iterables as arrays', async () => {
    const pulled = { n: 0 };
    const value = {
      account: { name: 'Ruta', image: null },
      at: new Date('2026-12-11T08:00:00.000Z'),
      games: counted(3, pulled),
      tags: ['a', 'b'],
    };
    expect(JSON.parse(await text(jsonObjectStream(value)))).toEqual({
      account: { name: 'Ruta', image: null },
      at: '2026-12-11T08:00:00.000Z',
      games: [{ n: 0 }, { n: 1 }, { n: 2 }],
      tags: ['a', 'b'],
    });
  });

  it('writes an empty async iterable as an empty array and skips undefined fields like JSON', async () => {
    const pulled = { n: 0 };
    expect(
      await text(
        jsonObjectStream({ games: counted(0, pulled), gone: undefined, n: 1 }),
      ),
    ).toBe('{"games":[],"n":1}');
  });

  it('keeps the field order of the object', async () => {
    const pulled = { n: 0 };
    expect(
      await text(jsonObjectStream({ b: 1, games: counted(1, pulled), a: 2 })),
    ).toBe('{"b":1,"games":[{"n":0}],"a":2}');
  });

  it('reads the items only as the stream is read, never building the whole body (#474)', async () => {
    const pulled = { n: 0 };
    const big = 'x'.repeat(64 * 1024);
    const reader = jsonObjectStream({
      games: counted(5_000, pulled, (n) => ({ n, pgn: big })),
    }).getReader();
    let largest = 0;
    let total = 0;
    for (let chunk = 0; chunk < 10; chunk += 1) {
      const next = await reader.read();
      largest = Math.max(largest, next.value?.byteLength ?? 0);
      total += next.value?.byteLength ?? 0;
    }
    expect(pulled.n).toBeLessThanOrEqual(10);
    expect(largest).toBeLessThan(big.length + 100);
    expect(total).toBeLessThan(10 * (big.length + 100));
    await reader.cancel();
  });

  it('stops reading the items when the download is cancelled', async () => {
    const pulled = { n: 0 };
    const reader = jsonObjectStream({
      games: counted(100, pulled),
    }).getReader();
    // '{', '"games":', '[' and the first item.
    for (let chunk = 0; chunk < 4; chunk += 1) await reader.read();
    await reader.cancel();
    expect(pulled.n).toBe(1);
  });
});
