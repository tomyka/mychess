import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OldSettingsHash } from './old-hash';

const nav = vi.hoisted(() => ({
  replace: vi.fn<(to: string) => void>(),
  search: '',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.replace.mockReset();
  nav.search = '';
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('OldSettingsHash (#485)', () => {
  it('takes /settings#coaches to My coaches, keeping the tab', () => {
    nav.search = 'from=repertoires';
    window.history.replaceState(null, '', '/settings?from=repertoires#coaches');
    render(<OldSettingsHash />);
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith(
      '/settings/coaches?from=repertoires',
    );
  });

  it('takes /settings#training to Training', () => {
    window.history.replaceState(null, '', '/settings#training');
    render(<OldSettingsHash />);
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith('/settings/training');
  });

  it('stays on the list without a hash, or with another one', () => {
    window.history.replaceState(null, '', '/settings');
    render(<OldSettingsHash />);
    window.history.replaceState(null, '', '/settings#account');
    render(<OldSettingsHash />);
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
