import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BRAND, MARK_COLOURS } from '../lib/brand';
import { Logo, LogoMark } from './logo';

describe('Logo', () => {
  it('reads as the brand name and nothing else', () => {
    const { container } = render(<Logo />);
    expect(container.textContent).toBe(BRAND);
  });

  it('sets "My" in the accent colour and "Chess" in the text colour', () => {
    const { container } = render(<Logo />);
    const lead = container.querySelector('.text-accent');
    expect(lead?.textContent).toBe('My');
    expect(container.firstElementChild?.className).toContain('text-fg');
  });

  it('hides the mark from assistive technology (the text carries the name)', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.querySelector('title')).toBeNull();
  });
});

describe('LogoMark', () => {
  it('draws a green tile, a white M of four nodes and a yellow centre node', () => {
    const { container } = render(<LogoMark />);
    const tile = container.querySelector('rect');
    expect(tile?.getAttribute('fill')).toBe(MARK_COLOURS.tile);
    const path = container.querySelector('polyline');
    expect(path?.getAttribute('points')).toBe('16,48 16,18 32,38 48,18 48,48');
    expect(path?.getAttribute('stroke')).toBe(MARK_COLOURS.glyph);
    const nodes = [...container.querySelectorAll('circle')];
    expect(nodes.map((n) => n.getAttribute('fill'))).toEqual([
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.node,
    ]);
  });

  it('takes its size from the class it is given', () => {
    const { container } = render(<LogoMark className="size-10" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain(
      'size-10',
    );
  });
});
