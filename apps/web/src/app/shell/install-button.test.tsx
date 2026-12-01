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
import { InstallButton } from './install-button';

const t = MESSAGES.settings.install;
const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
  // jsdom has no <dialog> methods.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  cleanup();
  window.dispatchEvent(new Event('appinstalled'));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <InstallButton />
    </NextIntlClientProvider>,
  );
}

const install = () => screen.queryByRole('button', { name: t.short });

describe('InstallButton', () => {
  it('shows nothing until the browser offers an install', () => {
    renderButton();
    expect(install()).toBeNull();
  });

  it('opens the browser prompt on a press, once, then goes', async () => {
    renderButton();
    const prompt = vi.fn(() => Promise.resolve());
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, { prompt });
    act(() => {
      window.dispatchEvent(event);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.short }));
      await Promise.resolve();
    });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(install()).toBeNull();
  });

  it('is shown to a page that mounts after the offer came', () => {
    renderButton();
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, { prompt: () => Promise.resolve() });
    act(() => {
      window.dispatchEvent(event);
    });
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <InstallButton />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole('button', { name: t.short })).toHaveLength(2);
  });

  it('on iOS Safari opens a sheet with the Add to Home Screen steps', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(SAFARI);
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: t.short }));
    expect(screen.getByText(t.ios)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: t.close }));
    expect(screen.queryByText(t.ios)).toBeNull();
  });
});
