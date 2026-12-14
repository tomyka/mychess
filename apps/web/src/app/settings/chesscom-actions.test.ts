import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkChesscomCodeAction,
  requestChesscomCodeAction,
  unlinkChesscomAction,
} from './chesscom-actions';

const ACCOUNT = { id: 'a1' };

const server = vi.hoisted(() => ({
  request: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  check: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  unlink: vi.fn<(...args: unknown[]) => Promise<void>>(),
  revalidate: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: server.revalidate }));
vi.mock('../../server/session', () => ({
  requireOnboarded: () => Promise.resolve(ACCOUNT),
}));
vi.mock('../../server/chesscom-link', () => ({
  requestChesscomCode: server.request,
  checkChesscomCode: server.check,
  unlinkChesscomAccount: server.unlink,
}));

const OK = { ok: true, value: undefined };
const refused = (reason: string) => ({ ok: false, refusal: { reason } });

function formWith(username: string): FormData {
  const form = new FormData();
  form.set('username', username);
  return form;
}

beforeEach(() => {
  server.request.mockReset().mockResolvedValue(OK);
  server.check.mockReset().mockResolvedValue(OK);
  server.unlink.mockReset().mockResolvedValue(undefined);
  server.revalidate.mockReset();
});

describe('requestChesscomCodeAction', () => {
  it('asks for a code for the typed username and re-renders Settings', async () => {
    expect(await requestChesscomCodeAction({}, formWith('Rokas_P'))).toEqual(
      {},
    );
    expect(server.request).toHaveBeenCalledWith(
      ACCOUNT,
      'Rokas_P',
      expect.any(Date),
    );
    expect(server.revalidate).toHaveBeenCalledWith('/', 'layout');
  });

  it('passes a refusal on and re-renders nothing', async () => {
    server.request.mockResolvedValue(refused('chesscom.usernameInvalid'));
    expect(await requestChesscomCodeAction({}, formWith(''))).toEqual({
      refusal: 'chesscom.usernameInvalid',
    });
    expect(server.revalidate).not.toHaveBeenCalled();
  });
});

describe('checkChesscomCodeAction', () => {
  it('checks the code and re-renders Settings once linked', async () => {
    expect(await checkChesscomCodeAction()).toEqual({});
    expect(server.check).toHaveBeenCalledWith(ACCOUNT, expect.any(Date));
    expect(server.revalidate).toHaveBeenCalledWith('/', 'layout');
  });

  it('passes a refusal on', async () => {
    server.check.mockResolvedValue(refused('chesscom.codeNotFound'));
    expect(await checkChesscomCodeAction()).toEqual({
      refusal: 'chesscom.codeNotFound',
    });
    expect(server.revalidate).not.toHaveBeenCalled();
  });
});

describe('unlinkChesscomAction', () => {
  it('unlinks the session account and re-renders Settings', async () => {
    await unlinkChesscomAction();
    expect(server.unlink).toHaveBeenCalledWith(ACCOUNT);
    expect(server.revalidate).toHaveBeenCalledWith('/', 'layout');
  });
});
