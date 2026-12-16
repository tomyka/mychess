import { describe, expect, it } from 'vitest';
import {
  assignedForkRoute,
  assignedManageRoute,
  assignedRepertoirePath,
  assignedVariationRoute,
  importIntoRoute,
  readAssignedManageQuery,
  readImportQuery,
  readRepertoireQuery,
  readRepertoiresQuery,
  repertoireDeletedRoute,
  repertoireExportRoute,
  repertoireManageRoute,
  repertoireRoute,
  repertoireVariationRoute,
  repertoiresListPath,
  variationInUrl,
  variationUrl,
} from './repertoires';

describe('repertoireRoute', () => {
  it('is the repertoire list path followed by the id', () => {
    expect(repertoireRoute('3f1c')).toBe('/repertoires/3f1c');
    expect(repertoireRoute('a/b')).toBe('/repertoires/a%2Fb');
  });
});

describe('assignedRepertoirePath', () => {
  it('is the assigned repertoires path followed by the id, encoded', () => {
    expect(assignedRepertoirePath('3f1c')).toBe('/repertoires/assigned/3f1c');
    expect(assignedRepertoirePath('a/b')).toBe('/repertoires/assigned/a%2Fb');
  });
});

describe('repertoireVariationRoute', () => {
  it('opens the repertoire on one variation, the id encoded as a query value', () => {
    expect(repertoireVariationRoute('3f1c', 'c3')).toBe(
      '/repertoires/3f1c?variation=c3',
    );
    expect(repertoireVariationRoute('3f1c', 'a&b')).toBe(
      '/repertoires/3f1c?variation=a%26b',
    );
  });
});

describe('assignedVariationRoute', () => {
  it('opens an assigned repertoire on one variation, as its own page reads it', () => {
    expect(assignedVariationRoute('3f1c', 'c3')).toBe(
      '/repertoires/assigned/3f1c?variation=c3',
    );
    expect(assignedVariationRoute('a/b', 'a&b')).toBe(
      '/repertoires/assigned/a%2Fb?variation=a%26b',
    );
  });
});

describe('repertoireExportRoute', () => {
  it('is the English API path for the PGN download', () => {
    expect(repertoireExportRoute('3f1c')).toBe('/api/repertoires/3f1c/export');
    expect(repertoireExportRoute('a/b')).toBe('/api/repertoires/a%2Fb/export');
  });
});

describe('importIntoRoute', () => {
  it('preselects the target repertoire on the import page', () => {
    expect(importIntoRoute('3f1c')).toBe('/repertoires/import?i=3f1c');
  });

  it('encodes the id as a query value', () => {
    expect(importIntoRoute('a&b c')).toBe('/repertoires/import?i=a%26b%20c');
  });
});

describe('repertoiresListPath', () => {
  it('is My repertoires, filtered to a side or not (R-248)', () => {
    expect(repertoiresListPath(null)).toBe('/repertoires');
    expect(repertoiresListPath('white')).toBe('/repertoires?side=white');
    expect(repertoiresListPath('black')).toBe('/repertoires?side=black');
  });
});

describe('repertoireDeletedRoute', () => {
  it('is the repertoire list, told a repertoire was deleted', () => {
    expect(repertoireDeletedRoute).toBe('/repertoires?deleted=1');
  });
});

describe('the Repertoire screens (R-226)', () => {
  it('sits under the repertoire it manages', () => {
    expect(repertoireManageRoute('r1')).toBe('/repertoires/r1/manage');
  });

  it('sits under the assigned repertoire, the id encoded', () => {
    expect(assignedManageRoute('r 1')).toBe(
      '/repertoires/assigned/r%201/manage',
    );
  });

  it('opens the assigned one on "make my own copy"', () => {
    expect(assignedForkRoute('r 1')).toBe(
      '/repertoires/assigned/r%201/manage?fork=1',
    );
  });
});

// Each route that takes a query reads it beside its link builder (#402):
// what the builder writes, the reader reads back; anything else is absent.
describe('query readers (#402)', () => {
  /** A link's query as Next hands it to the page. */
  const queryOf = (link: string): Record<string, string> =>
    Object.fromEntries(new URL(link, 'http://x').searchParams);

  it('reads My repertoires’ deleted notice only from deleted=1', () => {
    expect(readRepertoiresQuery(queryOf(repertoireDeletedRoute))).toEqual({
      deleted: true,
      side: null,
    });
    expect(readRepertoiresQuery({ deleted: '0' }).deleted).toBe(false);
    expect(readRepertoiresQuery({ deleted: ['1'] }).deleted).toBe(false);
    expect(readRepertoiresQuery({}).deleted).toBe(false);
  });

  it('reads My repertoires’ side filter: White, Black or none (R-242, R-248)', () => {
    expect(readRepertoiresQuery(queryOf(repertoiresListPath('white')))).toEqual(
      { deleted: false, side: 'white' },
    );
    expect(readRepertoiresQuery({ side: 'black' }).side).toBe('black');
    expect(readRepertoiresQuery({}).side).toBeNull();
    expect(readRepertoiresQuery({ side: 'green' }).side).toBeNull();
    expect(readRepertoiresQuery({ side: ['white', 'black'] }).side).toBe(
      'white',
    );
  });

  it('opens the fork question only from fork=1', () => {
    expect(readAssignedManageQuery(queryOf(assignedForkRoute('a1')))).toEqual({
      forkOpen: true,
    });
    expect(readAssignedManageQuery({ fork: 'yes' })).toEqual({
      forkOpen: false,
    });
    expect(readAssignedManageQuery({})).toEqual({ forkOpen: false });
  });

  it('reads the variation a repertoire opens on, a well-formed id only', () => {
    expect(
      readRepertoireQuery(queryOf(repertoireVariationRoute('r1', 'c12'))),
    ).toEqual({ variationId: 'c12' });
    // An assigned repertoire's page reads the same query.
    expect(
      readRepertoireQuery(queryOf(assignedVariationRoute('r1', 'c12'))),
    ).toEqual({ variationId: 'c12' });
    // Only the shape chess gives a variation id (`c` and its number).
    for (const variation of ['', 'c-2', 'main', `c${'1'.repeat(20)}`])
      expect(readRepertoireQuery({ variation })).toEqual({ variationId: null });
    expect(readRepertoireQuery({ variation: ['c2'] })).toEqual({
      variationId: null,
    });
    expect(readRepertoireQuery({})).toEqual({ variationId: null });
  });

  it('sets or drops the variation in a page URL, keeping the rest (R-277)', () => {
    const page = 'https://mychess.test/repertoires/r1';
    expect(variationUrl(page, 'c2')).toBe('/repertoires/r1?variation=c2');
    expect(variationUrl(`${page}?variation=c2&x=1#top`, 'c3')).toBe(
      '/repertoires/r1?variation=c3&x=1#top',
    );
    expect(variationUrl(`${page}?x=1&variation=c2`, null)).toBe(
      '/repertoires/r1?x=1',
    );
    expect(variationUrl(`${page}?variation=c2`, null)).toBe('/repertoires/r1');
  });

  it('reads the variation a page URL names, as the page reads its query', () => {
    expect(variationInUrl('?variation=c12')).toBe('c12');
    expect(variationInUrl('?x=1&variation=c3')).toBe('c3');
    expect(variationInUrl('?variation=main')).toBeNull();
    expect(variationInUrl('?variation=c2&variation=c3')).toBeNull();
    expect(variationInUrl('')).toBeNull();
  });

  it('reads the repertoire an import was opened from', () => {
    expect(readImportQuery(queryOf(importIntoRoute('r 1')))).toEqual({
      into: 'r 1',
    });
    expect(readImportQuery({ i: ['r1'] })).toEqual({ into: undefined });
    expect(readImportQuery({})).toEqual({ into: undefined });
  });
});
