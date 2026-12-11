import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { EvalGraph } from './eval-graph';

const SCORES = [
  { kind: 'cp', cp: 20 },
  { kind: 'cp', cp: 30 },
  { kind: 'cp', cp: -400 },
] as const;

function draw(onGoto = vi.fn()): typeof onGoto {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <EvalGraph scores={SCORES} total={5} ply={1} onGoto={onGoto} />
    </NextIntlClientProvider>,
  );
  return onGoto;
}

describe('EvalGraph', () => {
  it('is an image named for what it shows', () => {
    draw();
    expect(
      screen.getByRole('img', { name: MESSAGES.games.game.graph }),
    ).toBeDefined();
  });
  it('writes each point to at most three decimals, so the server and browser render the same points', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph scores={SCORES} total={7} ply={1} onGoto={vi.fn()} />
      </NextIntlClientProvider>,
    );
    const numbers = (
      container.querySelector('polygon')?.getAttribute('points') ?? ''
    )
      .split(/[ ,]/)
      .filter((n) => n !== '');
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) expect(n).toMatch(/^-?\d+(\.\d{1,3})?$/);
    // 100 / 6 = 16.666..., written rounded.
    expect(numbers[2]).toBe('16.667');
  });
  it('jumps to the move pressed', () => {
    const onGoto = draw();
    fireEvent.click(screen.getByTestId('graph-ply-2'));
    expect(onGoto).toHaveBeenCalledWith(2);
  });
  it('draws White ahead above the middle and Black ahead below it', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[
            { kind: 'cp', cp: 400 },
            { kind: 'cp', cp: 0 },
            { kind: 'cp', cp: -400 },
          ]}
          total={3}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const [, , , height] = (
      container.querySelector('svg')?.getAttribute('viewBox') ?? ''
    )
      .split(' ')
      .map(Number);
    // The curve is the top edge of the area; its last two points close the
    // area along the bottom.
    const ys = (
      container.querySelector('polygon')?.getAttribute('points') ?? ''
    )
      .split(' ')
      .slice(0, -2)
      .map((point) => Number(point.split(',')[1]));
    const middle = (height ?? 0) / 2;
    expect(ys).toHaveLength(3);
    expect(ys[0]).toBeLessThan(middle);
    expect(ys[1]).toBeCloseTo(middle);
    expect(ys[2]).toBeGreaterThan(middle);
  });
  it.each([0, 4])(
    'draws the marker of ply %i whole, inside the graph',
    (at) => {
      const { container } = render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <EvalGraph scores={SCORES} total={5} ply={at} onGoto={vi.fn()} />
        </NextIntlClientProvider>,
      );
      const [, , width] = (
        container.querySelector('svg')?.getAttribute('viewBox') ?? ''
      )
        .split(' ')
        .map(Number);
      const marker = [...container.querySelectorAll('line')].find(
        (l) => l.getAttribute('x1') === l.getAttribute('x2'),
      );
      const x = Number(marker?.getAttribute('x1'));
      const half = Number(marker?.getAttribute('stroke-width')) / 2;
      expect(x - half).toBeGreaterThanOrEqual(0);
      expect(x + half).toBeLessThanOrEqual(width ?? 0);
    },
  );
  it('has a target for every analysed position only', () => {
    draw();
    expect(screen.getByTestId('graph-ply-0')).toBeDefined();
    expect(screen.queryByTestId('graph-ply-3')).toBeNull();
  });
  it("fills White's area down to the bottom, closed along it", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[
            { kind: 'cp', cp: 400 },
            { kind: 'cp', cp: -400 },
          ]}
          total={2}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const [, , , height] = (
      container.querySelector('svg')?.getAttribute('viewBox') ?? ''
    )
      .split(' ')
      .map(Number);
    const points = (
      container.querySelector('polygon')?.getAttribute('points') ?? ''
    ).split(' ');
    expect(points.slice(-2)).toEqual([
      `100,${String(height)}`,
      `0,${String(height)}`,
    ]);
  });
  it('draws one area per run of analysed positions, open where one is missing', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[
            { kind: 'cp', cp: 20 },
            { kind: 'cp', cp: 30 },
            undefined,
            { kind: 'cp', cp: -40 },
            { kind: 'cp', cp: -50 },
          ]}
          total={5}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const runs = [...container.querySelectorAll('polygon')].map((area) =>
      (area.getAttribute('points') ?? '')
        .split(' ')
        .slice(0, -2)
        .map((point) => Number(point.split(',')[0])),
    );
    expect(runs).toEqual([
      [0, 25],
      [75, 100],
    ]);
  });
  it('has no target for a position not analysed yet', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[{ kind: 'cp', cp: 20 }, undefined, { kind: 'cp', cp: 0 }]}
          total={3}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('graph-ply-0')).toBeDefined();
    expect(screen.queryByTestId('graph-ply-1')).toBeNull();
    expect(screen.getByTestId('graph-ply-2')).toBeDefined();
  });
});
