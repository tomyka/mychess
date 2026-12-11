const isAsyncIterable = (value: unknown): value is AsyncIterable<unknown> =>
  typeof value === 'object' && value !== null && Symbol.asyncIterator in value;

async function* arrayParts(
  items: AsyncIterable<unknown>,
): AsyncGenerator<string> {
  yield '[';
  let separator = '';
  for await (const item of items) {
    yield separator + JSON.stringify(item);
    separator = ',';
  }
  yield ']';
}

async function* objectParts(value: object): AsyncGenerator<string> {
  yield '{';
  let separator = '';
  for (const [key, field] of Object.entries(value)) {
    if (field === undefined) continue;
    yield `${separator}${JSON.stringify(key)}:`;
    separator = ',';
    if (isAsyncIterable(field)) yield* arrayParts(field);
    else yield JSON.stringify(field);
  }
  yield '}';
}

/**
 * A JSON object as a byte stream, written as it is read (#474): a property
 * whose value is an async iterable becomes an array written element by
 * element, so a large list is never built into one string. Other properties
 * are written as `JSON.stringify` writes them.
 */
export function jsonObjectStream(value: object): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const parts = objectParts(value);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await parts.next();
      if (next.done === true) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
}
