import { describe, expect, it } from 'vitest';
import { installMode, isIosSafari } from './install-mode';

describe('installMode', () => {
  it.each([
    [{ standalone: true, iosSafari: true, offered: true }, 'none'],
    [{ standalone: false, iosSafari: false, offered: true }, 'prompt'],
    [{ standalone: false, iosSafari: true, offered: true }, 'prompt'],
    [{ standalone: false, iosSafari: true, offered: false }, 'ios'],
    [{ standalone: false, iosSafari: false, offered: false }, 'none'],
  ] as const)('%j is %s', (env, mode) => {
    expect(installMode(env)).toBe(mode);
  });
});

describe('isIosSafari', () => {
  it.each([
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      true,
    ],
    [
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      true,
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1',
      false,
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/120.0 Mobile/15E148 Safari/605.1.15',
      false,
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
      false,
    ],
  ])('%s -> %s', (agent, expected) => {
    expect(isIosSafari(agent)).toBe(expected);
  });
});
