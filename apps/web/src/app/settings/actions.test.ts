import { ACCOUNT_REFUSALS } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteAccountAction,
  updateRepertoireLimitsAction,
  updateTrainingSettingsAction,
} from './actions';

const DB = { name: 'the db' };
const TO = 'ruta@example.lt';
const NOW = new Date('2026-10-22T08:00:00Z');

const server = vi.hoisted(() => ({
  deleteAccount: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  send: vi.fn<(message: unknown) => Promise<void>>(),
  signOut: vi.fn<() => Promise<void>>(),
  saveTraining: vi.fn<(...args: unknown[]) => Promise<void>>(),
  stored: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  revalidate: vi.fn(),
  fresh: true,
}));

/** The error the mocked `redirect` throws, naming where it sends. */
class Redirected extends Error {
  readonly to: string;

  constructor(to: string) {
    super(`redirect to ${to}`);
    this.to = to;
  }
}

vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: server.revalidate }));

vi.mock('@mychess/db', () => ({
  deleteConfirmedAccount: server.deleteAccount,
  updateProfile: vi.fn(),
  saveTrainingSettings: server.saveTraining,
  trainingSettings: server.stored,
}));

vi.mock('../../server/db', () => ({ getDb: () => DB }));
vi.mock('../../server/auth', () => ({
  getMailer: () => ({ send: server.send }),
}));
vi.mock('../../server/sign-out', () => ({ signOutHere: server.signOut }));

vi.mock('../../server/lichess-unlinked', () => ({
  forgetLichessUnlinked: vi.fn(),
}));
vi.mock('../../server/session', () => ({
  requireAccount: () => Promise.resolve({ id: 'a1' }),
  requireOnboarded: () => Promise.resolve({ id: 'a1' }),
  hasFreshSession: () => Promise.resolve(server.fresh),
}));

/** The delete form, confirmed by `typed`. */
function formOf(typed: string): FormData {
  const form = new FormData();
  form.set('confirmation', typed);
  return form;
}

const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.deleteAccount.mockReset().mockResolvedValue({
    ok: true,
    value: { confirmationMail: { to: TO } },
  });
  server.send.mockReset().mockResolvedValue(undefined);
  server.signOut.mockReset().mockResolvedValue(undefined);
  server.saveTraining.mockReset().mockResolvedValue(undefined);
  server.revalidate.mockReset();
  server.fresh = true;
  logged.mockClear();
  return () => {
    vi.useRealTimers();
  };
});

describe('deleteAccountAction (R-40, R-82, R-87)', () => {
  it('mails the confirmation, signs out and goes to sign-in', async () => {
    await expect(deleteAccountAction({}, formOf('Rūta'))).rejects.toEqual(
      new Redirected('/sign-in?deleted=1'),
    );
    expect(server.deleteAccount).toHaveBeenCalledWith(DB, {
      id: 'a1',
      typed: 'Rūta',
      now: NOW,
    });
    expect(server.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: TO }),
    );
    expect(server.signOut).toHaveBeenCalledOnce();
  });

  it('logs a failed mail with no address in it, and still signs out', async () => {
    server.send.mockRejectedValue(
      Object.assign(new TypeError(`rejected recipient ${TO}`), { to: TO }),
    );
    await expect(deleteAccountAction({}, formOf('Rūta'))).rejects.toEqual(
      new Redirected('/sign-in?deleted=1'),
    );
    expect(logged).toHaveBeenCalledWith(
      'account deletion: confirmation mail not sent',
      'TypeError',
    );
    const text = logged.mock.calls.flat().map(String).join(' ');
    expect(text).not.toContain(TO);
    expect(server.signOut).toHaveBeenCalledOnce();
  });

  it('logs something thrown that is not an error by its kind only', async () => {
    server.send.mockRejectedValue(TO);
    await expect(deleteAccountAction({}, formOf('Rūta'))).rejects.toEqual(
      new Redirected('/sign-in?deleted=1'),
    );
    expect(logged).toHaveBeenCalledWith(
      'account deletion: confirmation mail not sent',
      'string',
    );
  });

  it('sends no mail when there is none to send', async () => {
    server.deleteAccount.mockResolvedValue({
      ok: true,
      value: { confirmationMail: null },
    });
    await expect(deleteAccountAction({}, formOf('Rūta'))).rejects.toEqual(
      new Redirected('/sign-in?deleted=1'),
    );
    expect(server.send).not.toHaveBeenCalled();
  });

  it('shows a refusal and neither mails nor signs out', async () => {
    server.deleteAccount.mockResolvedValue({
      ok: false,
      refusal: { reason: ACCOUNT_REFUSALS.deleteNameMismatch },
    });
    expect(await deleteAccountAction({}, formOf('x'))).toEqual({
      refusal: ACCOUNT_REFUSALS.deleteNameMismatch,
    });
    expect(server.send).not.toHaveBeenCalled();
    expect(server.signOut).not.toHaveBeenCalled();
  });

  // A stolen old session cannot delete the account (R-285, as R-84, R-95).
  it('asks a session signed in over a day ago to sign in again, deleting nothing', async () => {
    server.fresh = false;
    expect(await deleteAccountAction({}, formOf('Rūta'))).toEqual({
      refusal: 'settings.delete.notFresh',
    });
    expect(server.deleteAccount).not.toHaveBeenCalled();
    expect(server.send).not.toHaveBeenCalled();
    expect(server.signOut).not.toHaveBeenCalled();
  });
});

/** The training form with its the budget and the variations a day. */
function trainingForm(
  reviewBudget: string,
  variationsPerDay: string,
): FormData {
  const form = new FormData();
  form.set('reviewBudget', reviewBudget);
  form.set('breakEvery', '10');
  form.set('learningHold', '40');
  form.set('variationsPerDay', variationsPerDay);
  return form;
}

describe('updateTrainingSettingsAction (R-62, R-205, R-269)', () => {
  it('saves the limits for the session account and says so', async () => {
    const form = trainingForm('40', '0');
    form.set('playerId', 'someone-else');
    form.set('learnArrows', 'on');
    expect(await updateTrainingSettingsAction({}, form)).toEqual({
      saved: true,
    });
    expect(server.saveTraining).toHaveBeenCalledExactlyOnceWith(
      DB,
      'a1',
      {
        reviewBudget: 40,
        breakEvery: 10,
        learningHold: 40,
        variationsPerDay: 0,
        learnArrows: true,
        ownVariationsPerDay: new Map(),
      },
      NOW,
    );
    expect(server.revalidate).toHaveBeenCalledExactlyOnceWith('/', 'layout');
  });

  it('fails the whole save, and refreshes nothing, when a write fails', async () => {
    server.saveTraining.mockRejectedValue(new Error('write failed'));
    await expect(
      updateTrainingSettingsAction({}, trainingForm('20', '1')),
    ).rejects.toThrow('write failed');
    expect(server.revalidate).not.toHaveBeenCalled();
  });

  it('turns the arrows off when the box is not ticked (R-205)', async () => {
    expect(
      await updateTrainingSettingsAction({}, trainingForm('20', '1')),
    ).toEqual({ saved: true });
    expect(server.saveTraining).toHaveBeenCalledExactlyOnceWith(
      DB,
      'a1',
      expect.objectContaining({ learnArrows: false }),
      NOW,
    );
  });

  it('turns the arrows on only for a ticked box, not any value sent', async () => {
    const form = trainingForm('20', '1');
    form.set('learnArrows', 'false');
    await updateTrainingSettingsAction({}, form);
    expect(server.saveTraining).toHaveBeenCalledExactlyOnceWith(
      DB,
      'a1',
      expect.objectContaining({ learnArrows: false }),
      NOW,
    );
  });

  // The ranges are the domain's (parseTrainingSettings); one refusal of
  // each limit shows the action passes it on and saves nothing.
  it.each([
    ['a budget of 9', '9', '1', 'training.settings.reviewBudget'],
    [
      'a blank variations a day',
      '20',
      '',
      'training.settings.variationsPerDay',
    ],
    ['6 variations a day', '20', '6', 'training.settings.variationsPerDay'],
  ])('refuses %s and saves nothing', async (_name, size, perDay, refusal) => {
    expect(
      await updateTrainingSettingsAction({}, trainingForm(size, perDay)),
    ).toEqual({ refusal });
    expect(server.saveTraining).not.toHaveBeenCalled();
    expect(server.revalidate).not.toHaveBeenCalled();
  });

  it('refuses a form without the fields', async () => {
    expect(await updateTrainingSettingsAction({}, new FormData())).toEqual({
      refusal: 'training.settings.reviewBudget',
    });
  });
});

/** The training form, valid, with each repertoire's field as `numbers` gives it. */
function withRepertoires(numbers: Record<string, string>): FormData {
  const form = trainingForm('20', '1');
  for (const [id, value] of Object.entries(numbers))
    form.set(`repertoire:${id}`, value);
  return form;
}

describe('updateTrainingSettingsAction, each repertoire’s number (R-238, R-269)', () => {
  it('saves each repertoire’s number for the session account, blank as the default', async () => {
    const form = withRepertoires({ 'r-1': '', 'r-2': '3', 'r-3': ' 0 ' });
    expect(await updateTrainingSettingsAction({}, form)).toEqual({
      saved: true,
    });
    expect(server.saveTraining).toHaveBeenCalledExactlyOnceWith(
      DB,
      'a1',
      {
        reviewBudget: 20,
        breakEvery: 10,
        learningHold: 40,
        variationsPerDay: 1,
        learnArrows: false,
        ownVariationsPerDay: new Map([
          ['r-1', null],
          ['r-2', 3],
          ['r-3', 0],
        ]),
      },
      NOW,
    );
    expect(server.revalidate).toHaveBeenCalledExactlyOnceWith('/', 'layout');
  });

  it('refuses a repertoire’s number out of range, names the repertoire and saves nothing', async () => {
    const form = withRepertoires({ 'r-1': '4', 'r-2': '6' });
    expect(await updateTrainingSettingsAction({}, form)).toEqual({
      refusal: 'training.settings.repertoireVariationsPerDay',
      repertoireId: 'r-2',
    });
    expect(server.saveTraining).not.toHaveBeenCalled();
    expect(server.revalidate).not.toHaveBeenCalled();
  });

  it('names the default first when it is refused too', async () => {
    const form = withRepertoires({ 'r-2': '6' });
    form.set('variationsPerDay', '6');
    expect(await updateTrainingSettingsAction({}, form)).toEqual({
      refusal: 'training.settings.variationsPerDay',
    });
  });
});

describe('updateRepertoireLimitsAction (R-238, R-269, #485)', () => {
  const STORED = {
    reviewBudget: 40,
    breakEvery: 10,
    learningHold: null,
    variationsPerDay: 2,
    learnArrows: true,
  };

  /** A Per repertoire form: only the repertoires' own numbers. */
  function limitsForm(numbers: Record<string, string>): FormData {
    const form = new FormData();
    for (const [id, value] of Object.entries(numbers)) {
      form.set(`repertoire:${id}`, value);
    }
    return form;
  }

  beforeEach(() => {
    server.stored.mockReset().mockResolvedValue({
      settings: STORED,
      repertoires: [],
    });
  });

  it('saves the numbers sent with the stored settings, for the session account', async () => {
    expect(
      await updateRepertoireLimitsAction(
        {},
        limitsForm({ 'r-1': '3', 'r-2': '' }),
      ),
    ).toEqual({ saved: true });
    expect(server.stored).toHaveBeenCalledExactlyOnceWith(DB, 'a1');
    expect(server.saveTraining).toHaveBeenCalledExactlyOnceWith(
      DB,
      'a1',
      {
        ...STORED,
        ownVariationsPerDay: new Map([
          ['r-1', 3],
          ['r-2', null],
        ]),
      },
      NOW,
    );
    expect(server.revalidate).toHaveBeenCalledExactlyOnceWith('/', 'layout');
  });

  it('refuses a number out of range, names the repertoire and saves nothing', async () => {
    expect(
      await updateRepertoireLimitsAction({}, limitsForm({ 'r-2': '51' })),
    ).toEqual({
      refusal: 'training.settings.repertoireVariationsPerDay',
      repertoireId: 'r-2',
    });
    expect(server.saveTraining).not.toHaveBeenCalled();
    expect(server.revalidate).not.toHaveBeenCalled();
  });
});
