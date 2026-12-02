import type { SideSummary } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { AnalysisControl, AnalysisResults } from './analysis-panel';
import type { RunStatus } from './analysis-run';

const g = MESSAGES.games.game;
const WHITE: SideSummary = {
  inaccuracy: 0,
  mistake: 1,
  blunder: 0,
  accuracy: 87,
};
const BLACK: SideSummary = {
  inaccuracy: 2,
  mistake: 0,
  blunder: 1,
  accuracy: 61,
};

const intl = (children: ReactNode): ReactNode => (
  <NextIntlClientProvider locale="en" messages={MESSAGES}>
    {children}
  </NextIntlClientProvider>
);

/** The control of a run over a game of 40 moves, `evaluated` positions in. */
function control(
  status: RunStatus,
  evaluated = 4,
  fromSave = false,
): {
  onStart: () => void;
  onStop: () => void;
  again: (status: RunStatus, evaluated: number) => void;
} {
  const onStart = vi.fn();
  const onStop = vi.fn();
  const view = (s: RunStatus, e: number): ReactNode =>
    intl(
      <AnalysisControl
        status={s}
        evaluated={e}
        total={40}
        onStart={onStart}
        onStop={onStop}
        fromSave={fromSave}
      />,
    );
  const { rerender } = render(view(status, evaluated));
  return {
    onStart,
    onStop,
    again: (s, e) => {
      rerender(view(s, e));
    },
  };
}

function results(
  status: RunStatus,
  summary: { white: SideSummary; black: SideSummary } | null = null,
  evaluated = 41,
  fromSave = false,
): void {
  render(
    intl(
      <AnalysisResults
        status={status}
        evaluated={evaluated}
        summary={summary}
        fromSave={fromSave}
      />,
    ),
  );
}

const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name });
const announced = (): string | null => screen.getByRole('status').textContent;
const credit = (): HTMLElement | null =>
  screen.queryByRole('link', { name: /GPLv3/ });

describe('AnalysisControl', () => {
  it('offers Analyse with the download note before a run', () => {
    const { onStart } = control('idle', 0);
    expect(screen.getByText(g.downloadNote)).toBeDefined();
    expect(announced()).toBe('');
    fireEvent.click(button(g.analyse));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('shows the progress and Stop while running', () => {
    const { onStart, onStop } = control('running');
    expect(screen.getByText('Analysing 3 of 40 moves')).toBeDefined();
    expect(screen.queryByText(g.downloadNote)).toBeNull();
    fireEvent.click(button(g.stop));
    expect(onStop).toHaveBeenCalledOnce();
    expect(onStart).not.toHaveBeenCalled();
  });
  it('offers Continue once stopped, saying where it stopped', () => {
    const { onStart } = control('stopped');
    expect(screen.queryByText('Analysing 3 of 40 moves')).toBeNull();
    expect(
      screen.getAllByText('Analysis stopped after 3 of 40 moves.'),
    ).toHaveLength(2);
    expect(announced()).toBe('Analysis stopped after 3 of 40 moves.');
    fireEvent.click(button(g.continue));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('says the engine stopped and offers Try again after a failure', () => {
    const { onStart } = control('failed');
    expect(screen.getAllByText(g.failed).length).toBeGreaterThan(0);
    expect(announced()).toBe(g.failed);
    fireEvent.click(button(g.tryAgain));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('says the engine could not be loaded when it never answered, with no button', () => {
    control('failed', 0);
    expect(announced()).toBe(g.loadFailed);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(g.failed)).toBeNull();
  });
  it('says the browser cannot run the engine, with no button', () => {
    control('unsupported', 0);
    expect(announced()).toBe(g.unsupported);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('announces the start, then every ten moves, then the end', () => {
    const { again } = control('running', 0);
    expect(announced()).toBe('Analysing 0 of 40 moves');
    again('running', 10);
    expect(screen.getByText('Analysing 9 of 40 moves')).toBeDefined();
    expect(announced()).toBe('Analysing 0 of 40 moves');
    again('running', 11);
    expect(announced()).toBe('Analysing 10 of 40 moves');
    again('running', 20);
    expect(announced()).toBe('Analysing 10 of 40 moves');
    again('done', 41);
    expect(announced()).toBe(g.announce.done);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('says nothing for a saved analysis shown on opening (R-289)', () => {
    control('done', 41, true);
    expect(announced()).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(g.downloadNote)).toBeNull();
  });
});

describe('AnalysisResults', () => {
  it('sums up each side once done and takes the focus', () => {
    results('done', { white: WHITE, black: BLACK });
    const white = screen.getByRole('group', {
      name: MESSAGES.games.filters.white,
    });
    const black = screen.getByRole('group', {
      name: MESSAGES.games.filters.black,
    });
    expect(white.textContent).toContain('Accuracy 87%');
    expect(white.textContent).toContain('1 mistake');
    expect(white.textContent).toContain('0 blunders');
    expect(black.textContent).toContain('1 blunder');
    expect(black.textContent).toContain('2 inaccuracies');
    expect(document.activeElement).toBe(
      screen.getByRole('region', { name: g.summary.title }),
    );
  });
  it('leaves the focus alone for a saved analysis shown on opening (R-289)', () => {
    results('done', { white: WHITE, black: BLACK }, 41, true);
    expect(screen.getByRole('region', { name: g.summary.title })).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });
  it('leaves the focus where the Player put it', () => {
    const field = document.body.appendChild(document.createElement('button'));
    field.focus();
    results('done', { white: WHITE, black: BLACK });
    expect(document.activeElement).toBe(field);
    field.remove();
  });
  it('shows no summary when done without one, nor before done', () => {
    results('done');
    results('running', { white: WHITE, black: BLACK });
    expect(screen.queryByRole('group')).toBeNull();
  });
  it('credits Stockfish with its licence once a position is analysed', () => {
    results('running', null, 1);
    expect(credit()?.getAttribute('href')).toBe(
      '/engine/stockfish-19.0.1/Copying.txt',
    );
    expect(
      screen.getByRole('link', { name: /Stockfish/ }).getAttribute('href'),
    ).toBe('/engine/stockfish-19.0.1/SOURCE.md');
    expect(
      screen.getByRole('link', { name: /Stockfish/ }).getAttribute('target'),
    ).toBe('_blank');
  });
  it('credits nobody before any position is analysed', () => {
    results('idle', null, 0);
    results('unsupported', null, 0);
    results('running', null, 0);
    results('failed', null, 0);
    expect(credit()).toBeNull();
  });
});
