import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RegisterServiceWorker } from './register-service-worker';

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

function stubWorker(register: () => Promise<unknown>): void {
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { register },
    configurable: true,
  });
}

describe('RegisterServiceWorker', () => {
  it('registers /sw.js once the page is on the client', () => {
    const register = vi.fn(() => Promise.resolve({}));
    stubWorker(register);
    render(<RegisterServiceWorker />);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('leaves the app a website when registration is refused', async () => {
    const register = vi.fn(() => Promise.reject(new Error('refused')));
    stubWorker(register);
    render(<RegisterServiceWorker />);
    await Promise.resolve();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a browser without service workers', () => {
    expect(() => render(<RegisterServiceWorker />)).not.toThrow();
  });
});
