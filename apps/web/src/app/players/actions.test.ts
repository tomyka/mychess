// The Prepare panel's action (R-326): it authenticates first, then hands
// the untrusted input to the use case with the session account.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepRowsAction } from './actions';

const ACCOUNT = { id: 'rokas' };
const ROWS = { kind: 'rows', side: 'white', source: 'games', rows: [] };

const server = vi.hoisted(() => ({
  session: vi.fn<() => Promise<unknown>>(),
  rows: vi.fn<(account: unknown, input: unknown, now: Date) => unknown>(),
}));

vi.mock('../../server/session', () => ({ requireOnboarded: server.session }));
vi.mock('../../server/prep', () => ({ prepRows: server.rows }));
vi.mock('../../server/fide-services', () => ({ fideServices: vi.fn() }));

beforeEach(() => {
  server.session.mockReset().mockResolvedValue(ACCOUNT);
  server.rows.mockReset().mockResolvedValue(ROWS);
});

describe('prepRowsAction', () => {
  it("gives the session account's rows for the input, as of now", async () => {
    const input = { side: 'white', games: [] };
    expect(await prepRowsAction(input)).toBe(ROWS);
    const [account, given, now] = server.rows.mock.calls[0] ?? [];
    expect(account).toBe(ACCOUNT);
    expect(given).toBe(input);
    expect(now).toBeInstanceOf(Date);
  });

  it('reads nothing for a visitor the session refuses', async () => {
    server.session.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(prepRowsAction({})).rejects.toThrow('NEXT_REDIRECT');
    expect(server.rows).not.toHaveBeenCalled();
  });
});
