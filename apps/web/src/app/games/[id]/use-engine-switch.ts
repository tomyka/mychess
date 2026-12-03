import { useCallback, useSyncExternalStore } from 'react';

/** Where the Player's choice is kept on this device. */
const KEY = 'mychess.engine';

const listeners = new Set<() => void>();
/** The choice as made in this page, for when storage is blocked or refuses. */
let chosen: boolean | null = null;

function read(): boolean {
  if (chosen !== null) return chosen;
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false; // storage blocked: the engine starts off
  }
}

function write(on: boolean): void {
  chosen = on;
  try {
    window.localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Kept for this page only: a blocked store never stops the switch working.
  }
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Forgets the choice made in this page: tests only. */
export function forgetEngineSwitch(): void {
  chosen = null;
}

/**
 * Whether the Player has the engine switched on, remembered on this device
 * (spec: live advantage bar). Off on the server and on first render, so the
 * page hydrates the same everywhere; nothing is downloaded until it is on.
 */
export function useEngineSwitch(): readonly [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  return [on, useCallback(write, [])];
}
