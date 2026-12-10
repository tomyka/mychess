import type { PaceHint } from '@mychess/chess';
import { DEFAULT_TRAINING_SETTINGS } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptPaceHintAction,
  dismissPaceHintAction,
} from './pace-hint-actions';

const DB = { name: 'the db' };

const server = vi.hoisted(() => ({
  hint: vi.fn<(account: unknown, now: Date) => Promise<PaceHint | null>>(),
  settings: vi.fn<(db: unknown, id: string) => Promise<unknown>>(),
  save: vi.fn<(...args: unknown[]) => Promise<void>>(),
  mark: vi.fn<(...args: unknown[]) => Promise<void>>(),
  refresh: vi.fn<() => void>(),
}));

vi.mock('@mychess/db', () => ({
  trainingSettings: server.settings,
  saveTrainingSettings: server.save,
  markPaceHint: server.mark,
}));
vi.mock('next/cache', () => ({ refresh: server.refresh }));
vi.mock('../../server/db', () => ({ getDb: () => DB }));
vi.mock('../../server/pace-hint', () => ({ currentPaceHint: server.hint }));
vi.mock('../../server/session', () => ({
  requireOnboarded: () => Promise.resolve({ id: 'rokas' }),
}));

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset();
  server.settings.mockResolvedValue({
    settings: { ...DEFAULT_TRAINING_SETTINGS, learnArrows: false },
    repertoires: [],
  });
});

describe('acceptPaceHintAction (R-307)', () => {
  it('saves the numbers of the pace the server suggests, keeping the arrows', async () => {
    server.hint.mockResolvedValue({
      direction: 'up',
      to: 'intensive',
      reason: 'easy',
    });
    await acceptPaceHintAction();
    expect(server.save).toHaveBeenCalledOnce();
    const [db, id, saved] = server.save.mock.calls[0] ?? [];
    expect(db).toBe(DB);
    expect(id).toBe('rokas');
    expect(saved).toEqual({
      reviewBudget: 40,
      breakEvery: 10,
      learningHold: 80,
      variationsPerDay: 2,
      learnArrows: false,
      ownVariationsPerDay: new Map(),
    });
    expect(server.refresh).toHaveBeenCalledOnce();
  });

  it('changes nothing when no pace is suggested any more', async () => {
    server.hint.mockResolvedValue(null);
    await acceptPaceHintAction();
    expect(server.save).not.toHaveBeenCalled();
    expect(server.refresh).toHaveBeenCalledOnce();
  });
});

describe('dismissPaceHintAction (R-307)', () => {
  it('notes that the suggestion was set aside, changing no number', async () => {
    await dismissPaceHintAction();
    expect(server.mark).toHaveBeenCalledOnce();
    const [db, id, now] = server.mark.mock.calls[0] ?? [];
    expect(db).toBe(DB);
    expect(id).toBe('rokas');
    expect(now).toBeInstanceOf(Date);
    expect(server.save).not.toHaveBeenCalled();
    expect(server.refresh).toHaveBeenCalledOnce();
  });
});
