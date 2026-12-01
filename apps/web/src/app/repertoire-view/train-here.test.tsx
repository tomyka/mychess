import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, TAIMANOV } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import { learning, trainNow } from './test-training';
import { TrainHere } from './train-here';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const know = MESSAGES.training.know;
const taimanov = graphOf(TAIMANOV, 'black');
const CHAPTER = 'c1';

function renderHere({ started = 0 }: { started?: number } = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <TrainHere
        training={trainNow({
          repertoireId: ID,
          learn: learning(ID, { chaptersPerDay: 1, started }),
        })}
        graph={taimanov}
        chapterId={CHAPTER}
      />
    </NextIntlClientProvider>,
  );
}

describe('TrainHere: Learn this chapter (R-272)', () => {
  it('links to learning the chapter with its new moves, and no line (R-272)', () => {
    renderHere();
    // The main line's own moves (c5 e6 cxd4 Nc6 Qc7 a6 Nf6) and those of
    // the variations: a6 after 6. Be2, Nf6 after 7. O-O and after 7. Be3
    // there, a6 after 6. g3.
    const chapter = screen.getByRole('link', {
      name: 'Learn this chapter (11)',
    });
    expect(chapter.getAttribute('href')).toBe(
      `/training?mode=learn&r=${ID}&chapter=${CHAPTER}`,
    );
    expect(screen.getAllByRole('link')).toEqual([chapter]);
  });

  it('has no Learn link where learning would teach nothing today', () => {
    renderHere({ started: 1 });
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('offers no "I know this" (R-274)', () => {
    renderHere();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByText('I know this')).toBeNull();
  });

  it('is hidden unless it holds a Learn link, so an empty one adds no gap', () => {
    renderHere({ started: 1 });
    const section = screen.getByRole('region', { name: know.section });
    const classes = section.className.split(/\s+/u);
    expect(classes).toEqual(
      expect.arrayContaining([
        'hidden',
        'has-[>a]:flex',
        // Text links (R-264): 16px apart, so the two underlines do not run on.
        'gap-x-4',
        'gap-y-2',
      ]),
    );
    // Hidden at every width now that nothing else lives here.
    expect(classes).not.toContain('flex');
    expect(classes).not.toContain('lg:hidden');
  });

  it('holds its Learn link as a direct child, which the selector needs', () => {
    renderHere();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.parentElement?.tagName)).toEqual([
      'SECTION',
    ]);
  });
});
