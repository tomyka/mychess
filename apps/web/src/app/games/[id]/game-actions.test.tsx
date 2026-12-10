import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { GameActions } from './game-actions';

const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';

const mocks = vi.hoisted(() => ({
  flip: vi.fn<(id: string) => Promise<void>>(),
  played: vi.fn<(id: string) => Promise<void>>(),
  remove: vi.fn<(id: string) => Promise<void>>(),
  refresh: vi.fn<() => void>(),
}));

vi.mock('./actions', () => ({
  flipGameSideAction: mocks.flip,
  switchGamePlayedAction: mocks.played,
  deleteGameAction: mocks.remove,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

const g = MESSAGES.games.game;

beforeEach(() => {
  mocks.flip.mockReset().mockResolvedValue(undefined);
  mocks.played.mockReset().mockResolvedValue(undefined);
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.refresh.mockReset();
});

function open(side: 'white' | 'black', played: 'online' | 'otb' = 'otb'): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameActions id={ID} side={side} played={played} />
    </NextIntlClientProvider>,
  );
}

describe('GameActions (#434)', () => {
  it('says which side the player had and offers the other', () => {
    open('white');
    expect(screen.getByText('I played White')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Switch to Black' }),
    ).toBeDefined();
  });

  it('says Black for a game as Black', () => {
    open('black');
    expect(screen.getByText('I played Black')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Switch to White' }),
    ).toBeDefined();
  });

  it('flips the side, then refreshes the page', async () => {
    open('white');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Black' }));
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledOnce();
    });
    expect(mocks.flip).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it('asks before deleting and cancel closes without deleting', () => {
    open('white');
    fireEvent.click(screen.getByRole('button', { name: g.delete }));
    expect(screen.getByText(g.confirmDelete)).toBeDefined();
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: g.cancel }));
    expect(screen.queryByText(g.confirmDelete)).toBeNull();
    expect(screen.getByRole('button', { name: g.delete })).toBeDefined();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('deletes the game once confirmed', async () => {
    open('white');
    fireEvent.click(screen.getByRole('button', { name: g.delete }));
    fireEvent.click(screen.getByRole('button', { name: g.confirm }));
    await waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(ID);
    });
  });

  it('disables the switch while the flip is pending', async () => {
    let finish: () => void = () => undefined;
    mocks.flip.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    open('white');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Black' }));
    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Switch to Black',
        }).disabled,
      ).toBe(true);
    });
    finish();
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledOnce();
    });
  });
});

describe('GameActions played (#486)', () => {
  it('says a game was over the board and offers online', () => {
    open('white', 'otb');
    expect(screen.getByText('Played over the board')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Mark as online' }),
    ).toBeDefined();
  });

  it('says a game was online and offers over the board', () => {
    open('white', 'online');
    expect(screen.getByText('Played online')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Mark as over the board' }),
    ).toBeDefined();
  });

  it('switches where it was played, then refreshes the page', async () => {
    open('white', 'otb');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as online' }));
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledOnce();
    });
    expect(mocks.played).toHaveBeenCalledExactlyOnceWith(ID);
    expect(mocks.flip).not.toHaveBeenCalled();
  });
});
