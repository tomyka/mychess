// A fake Lichess games endpoint for the E2E (#435), run by Playwright's
// webServer (`node e2e/support/fake-lichess-server.ts`, Node strips the
// types). It serves `GET /api/games/user/:id` as ndjson from the games a test
// sets, answering the filters the real API takes the way it would: `rated`,
// `perfType`, `since` (inclusive, ms), `max`, newest first. Control:
//   POST   /__control   {games, status}  sets what is served (status: a forced
//                                         HTTP status, or null for none)
//   GET    /__requests                    the games requests so far, with the
//                                         query parameters as received
//   DELETE /__requests                    forgets them
//   POST   /__rating    {id, rating}      sets the rapid rating `GET
//                                         /api/user/:id` serves for that id
//                                         (an id never set is a 404)
// The specs import only this file's types.
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { z } from 'zod';

/** A game the fake can serve: the fields the app reads, the rest implied. */
export interface FakeGame {
  readonly id: string;
  /** Epoch milliseconds. */
  readonly createdAt: number;
  readonly perf: string;
  readonly variant: string;
  readonly rated: boolean;
  /** The Lichess ids of the two sides. */
  readonly white: string;
  readonly black: string;
  readonly pgn: string;
}

/** One games request the fake received. */
export interface RecordedRequest {
  readonly userId: string;
  readonly query: Readonly<Record<string, string>>;
}

export interface FakeControl {
  readonly games: readonly FakeGame[];
  readonly status: number | null;
}

const controlSchema = z.object({
  games: z.array(
    z.object({
      id: z.string(),
      createdAt: z.number().int(),
      perf: z.string(),
      variant: z.string(),
      rated: z.boolean(),
      white: z.string(),
      black: z.string(),
      pgn: z.string(),
    }),
  ),
  status: z.number().int().min(100).max(599).nullable(),
});

const GAMES_PATH = /^\/api\/games\/user\/([^/]+)$/;
const USER_PATH = /^\/api\/user\/([^/]+)$/;

const ratingSchema = z.object({
  id: z.string().min(1),
  rating: z.number().int(),
});

/** A game as one ndjson line, in the shape the real stream has. */
function lineOf(game: FakeGame): string {
  const side = (id: string): { user: { name: string; id: string } } => ({
    user: { name: id, id },
  });
  return JSON.stringify({
    id: game.id,
    rated: game.rated,
    variant: game.variant,
    speed: game.perf,
    perf: game.perf,
    createdAt: game.createdAt,
    players: { white: side(game.white), black: side(game.black) },
    pgn: game.pgn,
  });
}

/** The games a request asks for, newest first, as the real API filters. */
function selected(
  games: readonly FakeGame[],
  query: Readonly<Record<string, string>>,
): FakeGame[] {
  const perfs = (query['perfType'] ?? '').split(',').filter((p) => p !== '');
  const since = Number(query['since'] ?? '0');
  const max = Number(query['max'] ?? String(games.length));
  return games
    .filter((game) => query['rated'] !== 'true' || game.rated)
    .filter((game) => perfs.length === 0 || perfs.includes(game.perf))
    .filter((game) => game.createdAt >= since)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, max);
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The control body as set, or undefined when it is no valid control. */
function controlOf(text: string): FakeControl | undefined {
  try {
    const parsed = controlSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The rating routes: sets a user's rapid rating, or serves it; false for any other route. */
function ratingRoute(
  ratings: Map<string, number>,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): boolean {
  const user = USER_PATH.exec(url.pathname);
  if (url.pathname === '/__rating' && request.method === 'POST') {
    void setRating(ratings, request, response);
  } else if (user !== null && request.method === 'GET') {
    serveUser(ratings, user[1] ?? '', response);
  } else {
    return false;
  }
  return true;
}

async function setRating(
  ratings: Map<string, number>,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const parsed = ratingOf(await bodyOf(request));
  if (parsed === undefined) {
    send(response, 400, { error: 'bad body' });
    return;
  }
  ratings.set(parsed.id, parsed.rating);
  send(response, 200, { id: parsed.id });
}

function ratingOf(text: string): z.infer<typeof ratingSchema> | undefined {
  try {
    const parsed = ratingSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function serveUser(
  ratings: ReadonlyMap<string, number>,
  userId: string,
  response: ServerResponse,
): void {
  const rating = ratings.get(userId);
  if (rating === undefined) {
    send(response, 404, { error: 'not found' });
    return;
  }
  send(response, 200, {
    id: userId,
    perfs: { rapid: { rating, games: 20, prov: false } },
  });
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

/**
 * Starts the fake on `port`, loopback only unless `host` says otherwise (the
 * CI stack's sidecar, whose port is published to the runner's loopback only);
 * resolves once it listens.
 */
export function startFakeLichess(
  port: number,
  host = '127.0.0.1',
): Promise<Server> {
  let control: FakeControl = { games: [], status: null };
  const requests: RecordedRequest[] = [];
  const ratings = new Map<string, number>();

  const setControl = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const next = controlOf(await bodyOf(request));
    if (next === undefined) {
      send(response, 400, { error: 'bad body' });
      return;
    }
    control = next;
    send(response, 200, { games: next.games.length });
  };

  const serveGames = (
    userId: string,
    url: URL,
    response: ServerResponse,
  ): void => {
    const query = Object.fromEntries(url.searchParams);
    requests.push({ userId, query });
    if (control.status !== null) {
      send(response, control.status, { error: 'forced status' });
      return;
    }
    response.writeHead(200, { 'content-type': 'application/x-ndjson' });
    response.end(
      selected(control.games, query)
        .map((game) => `${lineOf(game)}\n`)
        .join(''),
    );
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const match = GAMES_PATH.exec(url.pathname);
    if (url.pathname === '/__requests') {
      if (request.method === 'DELETE') requests.length = 0;
      send(response, 200, requests);
    } else if (url.pathname === '/__control' && request.method === 'POST') {
      void setControl(request, response);
    } else if (ratingRoute(ratings, request, response, url)) {
      // answered: a rating set, or a user's rating served
    } else if (match !== null && request.method === 'GET') {
      serveGames(match[1] ?? '', url, response);
    } else {
      send(response, 404, { error: 'not found' });
    }
  });
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      resolve(server);
    });
  });
}

if (import.meta.main) {
  const port = Number(process.env['FAKE_LICHESS_PORT'] ?? '3191');
  await startFakeLichess(port, process.env['FAKE_LICHESS_HOST']);
}
