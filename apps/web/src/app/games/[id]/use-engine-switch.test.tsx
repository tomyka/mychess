import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetEngineSwitch, useEngineSwitch } from './use-engine-switch';

afterEach(() => {
  forgetEngineSwitch();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('useEngineSwitch', () => {
  it('is off by default', () => {
    const { result } = renderHook(() => useEngineSwitch());
    expect(result.current[0]).toBe(false);
  });

  it('remembers the choice on the device', () => {
    const first = renderHook(() => useEngineSwitch());
    act(() => {
      first.result.current[1](true);
    });
    expect(first.result.current[0]).toBe(true);
    expect(window.localStorage.getItem('mychess.engine')).toBe('1');
    forgetEngineSwitch();
    const again = renderHook(() => useEngineSwitch());
    expect(again.result.current[0]).toBe(true);
  });

  it('starts on when the device remembers on, and turns off again', () => {
    window.localStorage.setItem('mychess.engine', '1');
    const { result } = renderHook(() => useEngineSwitch());
    expect(result.current[0]).toBe(true);
    act(() => {
      result.current[1](false);
    });
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem('mychess.engine')).toBe('0');
  });

  it('works for this page when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useEngineSwitch());
    expect(result.current[0]).toBe(false);
    act(() => {
      result.current[1](true);
    });
    expect(result.current[0]).toBe(true);
  });

  it('tells every viewer of the choice at once', () => {
    const a = renderHook(() => useEngineSwitch());
    const b = renderHook(() => useEngineSwitch());
    act(() => {
      a.result.current[1](true);
    });
    expect(b.result.current[0]).toBe(true);
  });
});
