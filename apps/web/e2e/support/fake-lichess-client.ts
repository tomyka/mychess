// The specs' side of the fake Lichess games server (fake-lichess-server.ts,
// #435): set what it serves, read what the app asked for.
import { z } from 'zod';
import { FAKE_LICHESS_URL } from './fake-lichess-env';
import type {
  FakeControl,
  FakeGame,
  RecordedRequest,
} from './fake-lichess-server';

const requestsSchema = z.array(
  z.object({ userId: z.string(), query: z.record(z.string(), z.string()) }),
);

/** Whether the fake answers: it does not when the app under test is external. */
export async function fakeLichessReachable(): Promise<boolean> {
  try {
    const response = await fetch(`${FAKE_LICHESS_URL}/__requests`);
    return response.ok;
  } catch {
    return false;
  }
}

/** Sets the games served, and a forced HTTP status (null: none). */
export async function serve(
  games: readonly FakeGame[],
  status: number | null = null,
): Promise<void> {
  const control: FakeControl = { games, status };
  const response = await fetch(`${FAKE_LICHESS_URL}/__control`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(control),
  });
  if (!response.ok)
    throw new Error(`fake Lichess refused: ${String(response.status)}`);
}

/** The games requests the fake has received since the last forget. */
export async function requestsSeen(): Promise<readonly RecordedRequest[]> {
  const response = await fetch(`${FAKE_LICHESS_URL}/__requests`);
  return requestsSchema.parse(await response.json());
}

/** Forgets the recorded requests. */
export async function forgetRequests(): Promise<void> {
  await fetch(`${FAKE_LICHESS_URL}/__requests`, { method: 'DELETE' });
}

/** Sets the rapid rating the fake serves for Lichess user `id`. */
export async function serveRating(id: string, rating: number): Promise<void> {
  const response = await fetch(`${FAKE_LICHESS_URL}/__rating`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, rating }),
  });
  if (!response.ok)
    throw new Error(`fake Lichess refused: ${String(response.status)}`);
}
