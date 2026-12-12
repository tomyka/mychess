// jsdom has no `matchMedia`: a test that needs the system's motion
// preference stubs it here (undone by `vi.unstubAllGlobals()`).
import { vi } from 'vitest';

/** The system asks for reduced motion (`reduce`), or not. */
export function prefersReducedMotion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList =>
    Object.assign(new EventTarget(), {
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
  );
}
