import { DEFAULT_TRAINING_SETTINGS } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LateDeadline } from '../lib/repertoire-training';
import { raiseForDeadlineAction } from './deadline-raise-actions';

const DB = { name: 'the db' };
const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';

const server = vi.hoisted(() => ({
  late: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  settings: vi.fn<(db: unknown, id: string) => Promise<unknown>>(),
  save: vi.fn<(...args: unknown[]) => Promise<void>>(),
  refresh: vi.fn<() => void>(),
}));

vi.mock('@mychess/db', () => ({
  trainingSettings: server.settings,
  saveTrainingSettings: server.save,
}));
vi.mock('next/cache', () => ({ refresh: server.refresh }));
vi.mock('../server/db', () => ({ getDb: () => DB }));
vi.mock('../server/deadline-raise', () => ({
  currentLateDeadline: server.late,
}));
vi.mock('../server/session', () => ({
  requireOnboarded: () => Promise.resolve({ id: 'rokas' }),
}));

const LATE: LateDeadline = {
  kind: 'late',
  daysLate: 4,
  raise: { perDay: 3, daysLate: 0 },
};

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset();
  server.settings.mockResolvedValue({
    settings: { ...DEFAULT_TRAINING_SETTINGS, learnArrows: false },
    repertoires: [],
  });
});

describe('raiseForDeadlineAction (R-317)', () => {
  it("sets the repertoire's own variations a day to the server's raise", async () => {
    server.late.mockResolvedValue(LATE);
    await raiseForDeadlineAction(ID);
    expect(server.late).toHaveBeenCalledWith({ id: 'rokas' }, ID);
    expect(server.save).toHaveBeenCalledOnce();
    const [db, id, saved, now] = server.save.mock.calls[0] ?? [];
    expect(db).toBe(DB);
    expect(id).toBe('rokas');
    expect(saved).toEqual({
      ...DEFAULT_TRAINING_SETTINGS,
      learnArrows: false,
      ownVariationsPerDay: new Map([[ID, 3]]),
    });
    expect(now).toBeInstanceOf(Date);
    expect(server.refresh).toHaveBeenCalledOnce();
  });

  it('raises from review only too', async () => {
    server.late.mockResolvedValue({
      kind: 'never',
      raise: { perDay: 1, daysLate: 0 },
    });
    await raiseForDeadlineAction(ID);
    const [, , saved] = server.save.mock.calls[0] ?? [];
    expect(saved).toMatchObject({ ownVariationsPerDay: new Map([[ID, 1]]) });
  });

  it('changes nothing once the estimate is in time, or at 5 a day', async () => {
    server.late.mockResolvedValue(null);
    await raiseForDeadlineAction(ID);
    server.late.mockResolvedValue({ ...LATE, raise: null });
    await raiseForDeadlineAction(ID);
    expect(server.save).not.toHaveBeenCalled();
    expect(server.refresh).toHaveBeenCalledTimes(2);
  });

  it('reads nothing for an id that is not one', async () => {
    await raiseForDeadlineAction('not-an-id');
    expect(server.late).not.toHaveBeenCalled();
    expect(server.save).not.toHaveBeenCalled();
  });
});
