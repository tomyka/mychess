import { positionKey } from '@mychess/chess';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import type { RepertoireGap } from '../../lib/repertoire-gaps';
import { GAPS_SHOWN, GapsSection, type GapsSectionProps } from './gaps-section';

const GRAPH = graphOf(LONDON);

/** After 1. d4: the London answers 1... d5 and 1... Nf6. */
const AFTER_D4 = positionKey(
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
);

/** The opponent first moves the London does not answer, as gaps. */
const ODD_MOVES = [
  'f5',
  'e5',
  'c5',
  'g6',
  'e6',
  'd6',
  'c6',
  'b6',
  'b5',
  'a6',
  'a5',
  'h6',
];

const gaps: RepertoireGap[] = ODD_MOVES.map((san, index) => ({
  fromKey: AFTER_D4,
  san,
  games: ODD_MOVES.length - index,
  lastGameId: `g-${san}`,
}));

function renderSection(props: Partial<GapsSectionProps> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GapsSection graph={GRAPH} gaps={gaps} {...props} />
    </NextIntlClientProvider>,
  );
}

const region = () =>
  screen.queryByRole('region', { name: 'Gaps from your games' });

describe('GapsSection (R-323)', () => {
  it('shows the top ten, most games first, then all of them on Show all', () => {
    renderSection();
    expect(screen.getAllByRole('listitem')).toHaveLength(GAPS_SHOWN);
    expect(screen.getAllByRole('listitem')[0]?.textContent).toContain(
      '1... f5',
    );
    expect(screen.getByText('12 games')).toBeDefined();
    expect(screen.queryByText('1... h6')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 12' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    expect(screen.getByText('1... h6')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Show all/u })).toBeNull();
  });

  it('has no Show all with ten gaps or fewer', () => {
    renderSection({ gaps: gaps.slice(0, GAPS_SHOWN) });
    expect(screen.getAllByRole('listitem')).toHaveLength(GAPS_SHOWN);
    expect(screen.queryByRole('button', { name: /Show all/u })).toBeNull();
  });

  it('links each gap to its most recent game', () => {
    renderSection({ gaps: gaps.slice(0, 1) });
    expect(
      screen.getByRole('link', { name: 'Latest game' }).getAttribute('href'),
    ).toBe('/games/g-f5');
    expect(screen.getByText('12 games')).toBeDefined();
  });

  it('offers Add a line on each gap of an own repertoire, giving its gap', () => {
    const onAdd = vi.fn<(gap: RepertoireGap) => void>();
    renderSection({ gaps: gaps.slice(0, 2), onAdd });
    const adds = screen.getAllByRole('button', { name: 'Add a line' });
    expect(adds).toHaveLength(2);
    adds[1]?.click();
    expect(onAdd).toHaveBeenCalledExactlyOnceWith(gaps[1]);
  });

  it('lists the gaps read-only without Add a line (an assigned repertoire)', () => {
    renderSection();
    expect(region()).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a line' })).toBeNull();
  });

  it('is hidden without gaps, or when no line reaches them any more', () => {
    renderSection({ gaps: [] });
    expect(region()).toBeNull();
    cleanup();
    renderSection({ graph: { ...GRAPH, moves: [], variations: [] } });
    expect(region()).toBeNull();
  });
});
