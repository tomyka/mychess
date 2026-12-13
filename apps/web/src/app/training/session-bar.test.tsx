import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FRAME_TRACK } from './frame-classes';
import { SessionBar } from './session-bar';

function renderBar(done: number, total: number): HTMLElement {
  const { container } = render(<SessionBar done={done} total={total} />);
  const bar = container.firstElementChild;
  if (!(bar instanceof HTMLElement)) throw new Error('no session bar');
  return bar;
}

/** The segments' states, in order. */
const states = (bar: HTMLElement): (string | undefined)[] =>
  Array.from(
    bar.querySelectorAll<HTMLElement>('[data-state]'),
    (segment) => segment.dataset['state'],
  );

const segmentsBox = (bar: HTMLElement): Element | null =>
  bar.querySelector('[data-bar="segments"]');

/** The continuous track's fill width, or null without a track. */
const fillWidth = (bar: HTMLElement): string | null => {
  const fill = bar.querySelector('[data-bar="track"] > div');
  return fill instanceof HTMLElement ? fill.style.width : null;
};

describe('the session bar (R-311)', () => {
  it('draws one segment per move: the finished filled, the asked one outlined, the rest empty', () => {
    const bar = renderBar(3, 6);
    expect(states(bar)).toEqual([
      'done',
      'done',
      'done',
      'current',
      'todo',
      'todo',
    ]);
    const [first, , , current, rest] = bar.querySelectorAll('[data-state]');
    expect(first?.className).toContain('bg-learned');
    expect(current?.className).toContain('bg-surface');
    expect(current?.className).toContain('ring-learned');
    expect(current?.className).toContain('ring-inset');
    expect(rest?.className).toContain('bg-border');
  });

  it('outlines the first move before any is finished', () => {
    expect(states(renderBar(0, 3))).toEqual(['current', 'todo', 'todo']);
  });

  it('fills every segment and outlines none once every move is finished', () => {
    expect(states(renderBar(4, 4))).toEqual(['done', 'done', 'done', 'done']);
  });

  it('keeps one segment per move of the fixed total, whatever is done (R-223)', () => {
    expect(states(renderBar(2, 20))).toHaveLength(20);
    expect(states(renderBar(19, 20))).toHaveLength(20);
  });

  it('is decoration in the header’s 8px box; the counter carries the words', () => {
    const bar = renderBar(1, 5);
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.className).toBe(FRAME_TRACK);
    expect(bar.className).toContain('h-2');
  });

  it('keeps a 2px gap up to 40 moves', () => {
    expect(segmentsBox(renderBar(0, 40))?.className).toContain('gap-0.5');
  });

  it('narrows the gap to 1px above 40 moves', () => {
    const box = segmentsBox(renderBar(0, 41));
    expect(box?.className).toContain('gap-px');
    expect(box?.className).not.toContain('gap-0.5');
  });

  it('keeps segments up to 60 moves', () => {
    const bar = renderBar(10, 60);
    expect(states(bar)).toHaveLength(60);
    expect(fillWidth(bar)).toBeNull();
  });

  it('becomes one track filled to the finished share above 60 moves', () => {
    const bar = renderBar(61, 244);
    expect(states(bar)).toEqual([]);
    expect(fillWidth(bar)).toBe('25%');
  });

  it('draws an empty track for a session of no moves', () => {
    const bar = renderBar(0, 0);
    expect(states(bar)).toEqual([]);
    expect(fillWidth(bar)).toBe('0%');
  });

  it('never fills the track past its end', () => {
    expect(fillWidth(renderBar(70, 61))).toBe('100%');
  });
});
