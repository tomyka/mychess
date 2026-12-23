import { ECO_ENTRY_COUNT } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  learnPath,
  practicePath,
  prepCheckPath,
  selfTestPath,
  trainingPath,
  trainingResultsRoute,
} from './training';
import { readTrainingQuery } from './training-query';
import { ROUTES } from './paths';

describe('trainingPath', () => {
  it('is the training page in a mode, over every repertoire', () => {
    expect(ROUTES.training).toBe('/training');
    expect(trainingPath('review')).toBe('/training?mode=review');
    expect(trainingPath('learn')).toBe('/training?mode=learn');
  });

  it('scopes it to one repertoire, the id encoded as a query value', () => {
    expect(trainingPath('learn', 'a&b c')).toBe(
      '/training?mode=learn&r=a%26b%20c',
    );
  });
});

describe('learnPath (R-272)', () => {
  it('learns one variation of a repertoire, the variation id encoded', () => {
    expect(learnPath('r1', { variationId: 'c 1' })).toBe(
      '/training?mode=learn&r=r1&variation=c%201',
    );
  });
});

describe('trainingResultsRoute', () => {
  it('is the results endpoint', () => {
    expect(trainingResultsRoute).toBe('/api/training/results');
  });
});

// Each route that takes a query reads it beside its link builder (#402):
// what the builder writes, the reader reads back; anything else is absent.
describe('query readers (#402)', () => {
  /** A link's query as Next hands it to the page. */
  const queryOf = (link: string): Record<string, string> =>
    Object.fromEntries(new URL(link, 'http://x').searchParams);

  describe('readTrainingQuery (R-142, R-206)', () => {
    const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
    const OTHER = '0b6c2a4e-1f3d-4e5a-8b7c-9d0e1f2a3b4c';

    it('reads back what trainingPath and learnPath write', () => {
      expect(readTrainingQuery(queryOf(trainingPath('learn', ID)))).toEqual({
        mode: 'learn',
        scope: { kind: 'repertoire', repertoireId: ID },
        focus: null,
      });
      expect(
        readTrainingQuery(queryOf(learnPath(ID, { variationId: 'c1' }))).focus,
      ).toEqual({ repertoireId: ID, variationId: 'c1' });
    });

    it('reads back what practicePath writes, a variation focused or none (R-320)', () => {
      expect(practicePath('r 1')).toBe('/training?mode=practice&r=r%201');
      expect(practicePath('r1', 'c 1')).toBe(
        '/training?mode=practice&r=r1&variation=c%201',
      );
      expect(readTrainingQuery(queryOf(practicePath(ID)))).toEqual({
        mode: 'practice',
        scope: { kind: 'repertoire', repertoireId: ID },
        focus: null,
      });
      expect(readTrainingQuery(queryOf(practicePath(ID, 'c2'))).focus).toEqual({
        repertoireId: ID,
        variationId: 'c2',
      });
    });

    it('reads back what selfTestPath writes, a variation focused or none (R-321)', () => {
      expect(selfTestPath('r 1')).toBe('/training?mode=test&r=r%201');
      expect(selfTestPath('r1', 'c 1')).toBe(
        '/training?mode=test&r=r1&variation=c%201',
      );
      expect(readTrainingQuery(queryOf(selfTestPath(ID)))).toEqual({
        mode: 'test',
        scope: { kind: 'repertoire', repertoireId: ID },
        focus: null,
      });
      expect(readTrainingQuery(queryOf(selfTestPath(ID, 'c2'))).focus).toEqual({
        repertoireId: ID,
        variationId: 'c2',
      });
    });

    it('is a review of every repertoire with nothing given', () => {
      expect(readTrainingQuery({})).toEqual({
        mode: 'review',
        scope: { kind: 'all' },
        focus: null,
      });
    });

    it('falls back to review for an unknown or repeated mode', () => {
      for (const mode of ['drill', '', ['learn', 'learn']])
        expect(readTrainingQuery({ mode }).mode).toBe('review');
    });

    it('drops a repertoire that is not one uuid', () => {
      for (const r of ['not-a-uuid', '', [ID, OTHER]])
        expect(readTrainingQuery({ mode: 'learn', r })).toEqual({
          mode: 'learn',
          scope: { kind: 'all' },
          focus: null,
        });
    });

    it('reads a variation to learn with r=', () => {
      expect(
        readTrainingQuery({ mode: 'learn', r: ID, variation: 'c1' }).focus,
      ).toEqual({ repertoireId: ID, variationId: 'c1' });
      expect(
        readTrainingQuery({ mode: 'learn', r: ID, variation: 'c1' }).scope,
      ).toEqual({ kind: 'repertoire', repertoireId: ID });
    });

    it('drops the focus outside learn, without r=, or with a malformed variation', () => {
      expect(
        readTrainingQuery({ mode: 'review', r: ID, variation: 'c1' }).focus,
      ).toBeNull();
      expect(readTrainingQuery({ mode: 'learn', variation: 'c1' }).focus).toBe(
        null,
      );
      for (const variation of ['', 'x'.repeat(21), 'main', ['c1', 'c2']])
        expect(
          readTrainingQuery({ mode: 'learn', r: ID, variation }).focus,
        ).toBeNull();
    });

    it('reads back what prepCheckPath writes: a self-test over the side and the entries (R-326)', () => {
      expect(prepCheckPath('black', [12, 0, 345])).toBe(
        '/training?mode=prep&side=black&o=12,0,345',
      );
      expect(
        readTrainingQuery(queryOf(prepCheckPath('black', [12, 0, 345]))),
      ).toEqual({
        mode: 'test',
        scope: { kind: 'prep', side: 'black', entries: [12, 0, 345] },
        focus: null,
      });
    });

    it('takes 1 to 50 entry ids, each within the opening table', () => {
      const ids = (count: number) => Array.from({ length: count }, (_, i) => i);
      expect(
        readTrainingQuery(queryOf(prepCheckPath('white', ids(50)))).scope,
      ).toEqual({ kind: 'prep', side: 'white', entries: ids(50) });
      expect(
        readTrainingQuery(
          queryOf(prepCheckPath('white', [ECO_ENTRY_COUNT - 1])),
        ).scope,
      ).toEqual({
        kind: 'prep',
        side: 'white',
        entries: [ECO_ENTRY_COUNT - 1],
      });
    });

    it('asks nothing for a malformed prep address: a bad side, no ids, too many, or one out of range', () => {
      const nothing = { kind: 'prep', side: 'white', entries: [] };
      for (const params of [
        { mode: 'prep', side: 'red', o: '1' },
        { mode: 'prep', side: 'black' },
        { mode: 'prep', side: 'black', o: '' },
        { mode: 'prep', side: 'black', o: '1,,2' },
        { mode: 'prep', side: 'black', o: '-1' },
        { mode: 'prep', side: 'black', o: '1.5' },
        { mode: 'prep', side: 'black', o: '0x1' },
        { mode: 'prep', side: 'black', o: String(ECO_ENTRY_COUNT) },
        { mode: 'prep', side: 'black', o: ['1', '2'] },
        {
          mode: 'prep',
          side: 'black',
          o: Array.from({ length: 51 }, (_, i) => i).join(','),
        },
      ])
        expect(readTrainingQuery(params)).toEqual({
          mode: 'test',
          scope: nothing,
          focus: null,
        });
    });

    it('ignores a line, as learning starts at variation scope only (R-272)', () => {
      expect(
        readTrainingQuery({ mode: 'learn', r: ID, variation: 'c1', line: '0' })
          .focus,
      ).toEqual({ repertoireId: ID, variationId: 'c1' });
    });
  });
});
