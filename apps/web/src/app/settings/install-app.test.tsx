import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { InstallApp } from './install-app';

const t = MESSAGES.settings.install;
const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function setBrowser(options: {
  readonly standalone?: boolean;
  readonly userAgent?: string;
}): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: options.standalone === true })),
  );
  if (options.userAgent !== undefined) {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(options.userAgent);
  }
}

function renderCard(): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <InstallApp />
    </NextIntlClientProvider>,
  );
}

/** The browser offers its install prompt; returns the event it sent. */
function offer(prompt: () => Promise<void>): Event {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  Object.assign(event, { prompt });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

/** The line saying the browser has no install to offer (#485). */
const none = () => screen.queryByText(t.none);
const button = () => screen.queryByRole('button', { name: t.button });

beforeEach(() => {
  setBrowser({});
});

afterEach(() => {
  cleanup();
  // The offer is held for the whole visit: end it between tests.
  window.dispatchEvent(new Event('appinstalled'));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('InstallApp', () => {
  it('says there is no install until the browser offers one', () => {
    renderCard();
    expect(none()).not.toBeNull();
  });

  it('offers a button when the browser offers its prompt, and keeps the infobar away', () => {
    renderCard();
    const event = offer(() => Promise.resolve());
    expect(none()).toBeNull();
    expect(screen.getByText(t.intro)).toBeDefined();
    expect(button()).not.toBeNull();
    expect(event.defaultPrevented).toBe(true);
  });

  it('opens the prompt once on click, then withdraws the button', async () => {
    renderCard();
    const prompt = vi.fn(() => Promise.resolve());
    offer(prompt);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.button }));
      await Promise.resolve();
    });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(none()).not.toBeNull();
  });

  it('withdraws the offer when the app gets installed', () => {
    renderCard();
    offer(() => Promise.resolve());
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(none()).not.toBeNull();
  });

  it('says there is no install when the app already runs installed', () => {
    setBrowser({ standalone: true });
    renderCard();
    offer(() => Promise.resolve());
    expect(none()).not.toBeNull();
  });

  it('treats the iOS home-screen flag as installed', () => {
    setBrowser({ userAgent: SAFARI });
    Object.defineProperty(navigator, 'standalone', {
      value: true,
      configurable: true,
    });
    renderCard();
    expect(none()).not.toBeNull();
    Reflect.deleteProperty(navigator, 'standalone');
  });

  it('tells iOS Safari how to add it to the home screen, with no button', () => {
    setBrowser({ userAgent: SAFARI });
    renderCard();
    expect(none()).toBeNull();
    expect(screen.getByText(t.ios)).toBeDefined();
    expect(button()).toBeNull();
  });
});
