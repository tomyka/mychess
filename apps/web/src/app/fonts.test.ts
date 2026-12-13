// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

// next/font is compiled by Next; here each loader names its variable and
// records the options it was called with.
const calls = vi.hoisted(() => new Map<string, unknown>());
vi.mock('next/font/google', () => {
  const loader =
    (name: string) =>
    (options: { variable: string }): { variable: string } => {
      calls.set(name, options);
      return { variable: `${name}-class` };
    };
  return {
    Inter: loader('Inter'),
    Inter_Tight: loader('Inter_Tight'),
    JetBrains_Mono: loader('JetBrains_Mono'),
  };
});

const { FONT_VARIABLES } = await import('./fonts');

describe('the app fonts (R-219, R-311)', () => {
  it('puts every font variable on the document', () => {
    expect(FONT_VARIABLES.split(' ')).toEqual([
      'Inter-class',
      'Inter_Tight-class',
      'JetBrains_Mono-class',
    ]);
  });

  it('loads Inter Tight 600/700 and JetBrains Mono 500 with Latin Extended, as the variables tokens.css reads', () => {
    expect(calls.get('Inter_Tight')).toMatchObject({
      subsets: ['latin', 'latin-ext'],
      weight: ['600', '700'],
      variable: '--font-inter-tight',
    });
    expect(calls.get('JetBrains_Mono')).toMatchObject({
      subsets: ['latin', 'latin-ext'],
      weight: ['500'],
      variable: '--font-jetbrains-mono',
    });
    expect(calls.get('Inter')).toMatchObject({
      subsets: ['latin', 'latin-ext'],
      variable: '--font-inter',
    });
  });
});
