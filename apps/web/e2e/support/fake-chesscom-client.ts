// The specs' side of the fake Chess.com server (fake-chesscom-server.ts,
// #436): set what it serves, read what the app asked for.
import { z } from 'zod';
import { FAKE_CHESSCOM_URL } from './fake-chesscom-env';
import type {
  FakeChesscomControl,
  FakeChesscomGame,
  FakeChesscomPlayer,
} from './fake-chesscom-server';

const requestsSchema = z.array(z.string());

/** Whether the fake answers: it does not when the app under test is external. */
export async function fakeChesscomReachable(): Promise<boolean> {
  try {
    const response = await fetch(`${FAKE_CHESSCOM_URL}/__requests`);
    return response.ok;
  } catch {
    return false;
  }
}

/** Sets the player and the games served, and a forced status for the games. */
export async function serveChesscom(
  player: FakeChesscomPlayer | null,
  games: readonly FakeChesscomGame[] = [],
  status: number | null = null,
): Promise<void> {
  const control: FakeChesscomControl = { player, games, status };
  const response = await fetch(`${FAKE_CHESSCOM_URL}/__control`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(control),
  });
  if (!response.ok)
    throw new Error(`fake Chess.com refused: ${String(response.status)}`);
}

/** The paths the fake has been asked for since the last forget. */
export async function chesscomRequestsSeen(): Promise<readonly string[]> {
  const response = await fetch(`${FAKE_CHESSCOM_URL}/__requests`);
  return requestsSchema.parse(await response.json());
}

/** Forgets the recorded requests. */
export async function forgetChesscomRequests(): Promise<void> {
  await fetch(`${FAKE_CHESSCOM_URL}/__requests`, { method: 'DELETE' });
}
