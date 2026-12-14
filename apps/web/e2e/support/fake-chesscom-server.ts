// A fake Chess.com published-data API for the E2E (#436), run by
// Playwright's webServer (`node e2e/support/fake-chesscom-server.ts`, Node
// strips the types). For the one player a test sets it serves:
//   GET /pub/player/:u                    the profile, with its Location
//   GET /pub/player/:u/games/archives     a URL for each month with a game
//   GET /pub/player/:u/games/YYYY/MM      that month's games, oldest first
// Any other player is a 404, as Chess.com answers an unknown username.
// Control:
//   POST   /__control  {player, games, status}  sets what is served (player:
//                                    {username, location} or null; status: a
//                                    forced HTTP status for the games, or null)
//   GET    /__requests               the paths asked for so far
//   DELETE /__requests               forgets them
// The specs import only this file's types.
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { z } from 'zod';

/** A game the fake can serve: the fields the app reads. */
export interface FakeChesscomGame {
  readonly url: string;
  /** Epoch milliseconds; served in seconds, as Chess.com does. */
  readonly endTime: number;
  readonly rated: boolean;
  readonly rules: string;
  readonly timeClass: string;
  readonly timeControl: string;
  readonly white: string;
  readonly black: string;
  readonly pgn: string;
}

export interface FakeChesscomPlayer {
  readonly username: string;
  readonly location: string;
}

export interface FakeChesscomControl {
  readonly player: FakeChesscomPlayer | null;
  readonly games: readonly FakeChesscomGame[];
  readonly status: number | null;
}

const controlSchema = z.object({
  player: z.object({ username: z.string(), location: z.string() }).nullable(),
  games: z.array(
    z.object({
      url: z.string(),
      endTime: z.number().int(),
      rated: z.boolean(),
      rules: z.string(),
      timeClass: z.string(),
      timeControl: z.string(),
      white: z.string(),
      black: z.string(),
      pgn: z.string(),
    }),
  ),
  status: z.number().int().min(100).max(599).nullable(),
});

const PLAYER_PATH = /^\/pub\/player\/([^/]+)(\/games\/.*)?$/;
const MONTH_PATH = /^\/games\/(\d{4})\/(\d{2})$/;

const twoDigits = (n: number): string => String(n).padStart(2, '0');

/** A game's month as Chess.com files it: "YYYY/MM" in UTC. */
function monthOf(game: FakeChesscomGame): string {
  const end = new Date(game.endTime);
  return `${String(end.getUTCFullYear())}/${twoDigits(end.getUTCMonth() + 1)}`;
}

/** A game in the shape the real month endpoint has. */
function served(game: FakeChesscomGame): unknown {
  return {
    url: game.url,
    pgn: game.pgn,
    end_time: Math.floor(game.endTime / 1000),
    rated: game.rated,
    rules: game.rules,
    time_class: game.timeClass,
    time_control: game.timeControl,
    white: { username: game.white, rating: 1400, result: 'win' },
    black: { username: game.black, rating: 1400, result: 'lose' },
  };
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The control body as set, or undefined when it is no valid control. */
function controlOf(text: string): FakeChesscomControl | undefined {
  try {
    const parsed = controlSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

/** The answer for one player path, given what is served. */
function playerAnswer(
  control: FakeChesscomControl,
  username: string,
  rest: string,
): { status: number; body: unknown } {
  const { player } = control;
  if (player?.username.toLowerCase() !== username) {
    return { status: 404, body: { message: 'not found' } };
  }
  if (rest === '') {
    return {
      status: 200,
      body: {
        username: player.username,
        location: player.location,
        player_id: 1,
      },
    };
  }
  if (control.status !== null) {
    return { status: control.status, body: { message: 'forced status' } };
  }
  return gamesAnswer(control.games, username, rest);
}

function gamesAnswer(
  games: readonly FakeChesscomGame[],
  username: string,
  rest: string,
): { status: number; body: unknown } {
  if (rest === '/games/archives') {
    const months = [...new Set(games.map(monthOf))].sort();
    return {
      status: 200,
      body: {
        archives: months.map(
          (month) =>
            `https://api.chess.com/pub/player/${username}/games/${month}`,
        ),
      },
    };
  }
  const month = MONTH_PATH.exec(rest);
  if (month === null) return { status: 404, body: { message: 'not found' } };
  const wanted = `${month[1] ?? ''}/${month[2] ?? ''}`;
  return {
    status: 200,
    body: {
      games: games
        .filter((game) => monthOf(game) === wanted)
        .sort((a, b) => a.endTime - b.endTime)
        .map(served),
    },
  };
}

/**
 * Starts the fake on `port`, loopback only unless `host` says otherwise (the
 * CI stack's sidecar, whose port is published to the runner's loopback only);
 * resolves once it listens.
 */
export function startFakeChesscom(
  port: number,
  host = '127.0.0.1',
): Promise<Server> {
  let control: FakeChesscomControl = { player: null, games: [], status: null };
  const requests: string[] = [];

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

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const player = PLAYER_PATH.exec(url.pathname);
    if (url.pathname === '/__requests') {
      if (request.method === 'DELETE') requests.length = 0;
      send(response, 200, requests);
    } else if (url.pathname === '/__control' && request.method === 'POST') {
      void setControl(request, response);
    } else if (player !== null && request.method === 'GET') {
      requests.push(url.pathname);
      const answer = playerAnswer(control, player[1] ?? '', player[2] ?? '');
      send(response, answer.status, answer.body);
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
  const port = Number(process.env['FAKE_CHESSCOM_PORT'] ?? '3192');
  await startFakeChesscom(port, process.env['FAKE_CHESSCOM_HOST']);
}
