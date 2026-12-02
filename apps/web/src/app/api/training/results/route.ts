import { countRateLimited, countWeighted, recordResults } from '@mychess/db';
import {
  accountStage,
  batchResponse,
  MAX_BATCH_BODY_BYTES,
  resultBatchSchema,
  TRAINING_RATE_LIMIT,
  TRAINING_REFUSALS,
  TRAINING_RESULTS_RATE_LIMIT,
  trainingRateKey,
  trainingResultsKey,
  unreadRefusal,
  type BatchOutcome,
  type TrainingResult,
} from '@mychess/domain';
import { z } from 'zod';
import { getDb } from '../../../../server/db';
import { getAccount } from '../../../../server/session';

// A player's own training: never kept by a browser or proxy cache.
const NO_STORE = { 'cache-control': 'no-store' };

/** The endpoint's answer to `outcome`, never kept by a cache. */
function respond(outcome: BatchOutcome): Response {
  const { status, body } = batchResponse(outcome);
  return Response.json(body, { status, headers: NO_STORE });
}

/**
 * POST a batch of training results (S6 decisions 2-6); the answer names
 * each result's fate by its id. Recorded for the session account only: a
 * player id in the body is stripped by the schema. The request is counted
 * as a batch before its body is read, so a flood of bad bodies is limited
 * too; a body the domain's unreadRefusal rejects (not JSON, too large) is
 * refused unread. A parsed batch is counted again by its results, so
 * large batches carry no more results a minute than small ones could.
 */
export async function POST(request: Request): Promise<Response> {
  const account = await getAccount();
  if (account === null) return respond({ kind: 'unauthenticated' });
  if (accountStage(account) !== 'onboarded')
    return respond({ kind: 'notOnboarded' });
  const now = new Date();
  const limited = await countRateLimited(
    getDb(),
    trainingRateKey(account.id),
    TRAINING_RATE_LIMIT,
    now,
  );
  if (!limited.ok)
    return respond({ kind: 'rateLimited', reason: limited.refusal.reason });
  const read = await readBatch(request);
  if (read.kind !== 'parsed') return respond(read);
  const results = await countWeighted(getDb(), {
    key: trainingResultsKey(account.id),
    rule: TRAINING_RESULTS_RATE_LIMIT,
    now,
    weight: read.batch.length,
  });
  if (!results.ok)
    return respond({ kind: 'rateLimited', reason: results.refusal.reason });
  const answers = await recordResults(getDb(), account.id, read.batch, now);
  return respond({ kind: 'recorded', answers });
}

/** A request body as read, or why it was not. */
type ReadBatch =
  | { readonly kind: 'parsed'; readonly batch: readonly TrainingResult[] }
  | { readonly kind: 'tooLarge' | 'notJson' | 'malformed' };

/**
 * The batch in the body: refused unread by its headers (unreadRefusal),
 * then read up to MAX_BATCH_BODY_BYTES whatever length it declares, since
 * a chunked request declares none.
 */
async function readBatch(request: Request): Promise<ReadBatch> {
  const unread = unreadRefusal({
    contentType: request.headers.get('content-type'),
    contentLength: request.headers.get('content-length'),
  });
  if (unread !== undefined) return unread;
  const body = await readCapped(request.body, MAX_BATCH_BODY_BYTES);
  if (body.kind === 'tooLarge') return body;
  const batch = batchTextSchema.safeParse(body.text);
  return batch.success
    ? { kind: 'parsed', batch: batch.data }
    : { kind: 'malformed' };
}

/** The text of a body as JSON, then as a batch. */
const batchTextSchema = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: 'custom', message: TRAINING_REFUSALS.badBatch });
      return z.NEVER;
    }
  })
  .pipe(resultBatchSchema);

type CappedBody =
  | { readonly kind: 'read'; readonly text: string }
  | { readonly kind: 'tooLarge' };

/**
 * The body's text, or tooLarge as soon as it passes `maxBytes`: the rest
 * is cancelled, never pulled from the client.
 */
async function readCapped(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<CappedBody> {
  if (body === null) return { kind: 'read', text: '' };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  let next = await reader.read();
  while (!next.done) {
    size += next.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return { kind: 'tooLarge' };
    }
    text += decoder.decode(next.value, { stream: true });
    next = await reader.read();
  }
  return { kind: 'read', text: text + decoder.decode() };
}
