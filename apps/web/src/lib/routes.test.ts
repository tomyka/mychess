import { GAME_SPEEDS } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  acceptedInvitePath,
  assignedVariationRoute,
  assignedForkRoute,
  assignedManageRoute,
  assignedRepertoirePath,
  coachGroupPath,
  coachPlayerPath,
  coachProgressPath,
  coachSharedRepertoirePath,
  gamePath,
  ALL_GAMES,
  addGamesPath,
  GAMES_PARAMS,
  GAMES_SEARCH_MAX,
  gamesListPath,
  importIntoRoute,
  invitePath,
  inviteTokenOf,
  learnPath,
  practicePath,
  repertoireDeletedRoute,
  accountDeletedRoute,
  repertoireVariationRoute,
  repertoireExportRoute,
  repertoireManageRoute,
  repertoireRoute,
  ROUTES,
  myCoachesPath,
  readAssignedManageQuery,
  readAddGamesFrom,
  readGamesQuery,
  readImportQuery,
  readLinkedQuery,
  variationInUrl,
  variationUrl,
  readRepertoireQuery,
  readRepertoiresQuery,
  readSettingsQuery,
  repertoiresListPath,
  readTrainingQuery,
  settingsPagePath,
  settingsPath,
  settingsScreenOfHash,
  SETTINGS_SCREENS,
  tabIdOf,
  trainingPath,
  trainingResultsRoute,
} from './routes';

describe('ROUTES', () => {
  it('names the repertoire list and the import page in English', () => {
    expect(ROUTES.repertoires).toBe('/repertoires');
    expect(ROUTES.repertoireImport).toBe('/repertoires/import');
  });

  it('names the coach dashboard and the "My coaches" screen of settings', () => {
    expect(ROUTES.coach).toBe('/coach');
    expect(ROUTES.myCoaches).toBe('/settings/coaches');
  });

  it('names the training screen of settings (R-205, #485)', () => {
    expect(ROUTES.trainingSettings).toBe('/settings/training');
  });
});

describe('invitePath', () => {
  it('is /invite/ followed by the token', () => {
    expect(invitePath('abc_-1')).toBe('/invite/abc_-1');
  });

  it('encodes the token as one path segment', () => {
    expect(invitePath('a/b?c')).toBe('/invite/a%2Fb%3Fc');
  });
});

describe('acceptedInvitePath (R-234)', () => {
  it('lands on Today with the coach, and the group when there is one', () => {
    expect(acceptedInvitePath('c1', null)).toBe('/?linked=c1');
    expect(acceptedInvitePath('c1', 'g1')).toBe('/?linked=c1&group=g1');
  });

  it('encodes the ids', () => {
    expect(acceptedInvitePath('a&b', 'c d')).toBe('/?linked=a%26b&group=c+d');
  });
});

describe('inviteTokenOf', () => {
  it('gives the token of an invite return path, else null', () => {
    const token = `${'A'.repeat(42)}_`;
    expect(inviteTokenOf(`/invite/${token}`)).toBe(token);
    expect(inviteTokenOf('/settings')).toBeNull();
    expect(inviteTokenOf(null)).toBeNull();
  });

  it('takes only a whole invite path, not one with more after the token', () => {
    expect(inviteTokenOf('/invite/abc/more')).toBeNull();
    expect(inviteTokenOf('/invite/abc?x=1')).toBeNull();
    expect(inviteTokenOf('/x/invite/abc')).toBeNull();
    expect(inviteTokenOf('/invite/')).toBeNull();
  });
});

// Where Settings goes back to is shell/nav-tabs' settingsBack (#400).
describe('settings from a tab', () => {
  it('carries the tab it is opened from', () => {
    expect(settingsPath('coach')).toBe('/settings?from=coach');
    expect(myCoachesPath('repertoires')).toBe(
      '/settings/coaches?from=repertoires',
    );
    expect(myCoachesPath('today')).toBe('/settings/coaches?from=today');
  });

  it('keeps the tab on any Settings page, and none when there is none (#485)', () => {
    expect(settingsPagePath(SETTINGS_SCREENS.profile, 'games')).toBe(
      '/settings/profile?from=games',
    );
    expect(settingsPagePath(SETTINGS_SCREENS.delete, null)).toBe(
      '/settings/delete',
    );
  });

  it('reads a tab id, and nothing else, from a query value', () => {
    expect(tabIdOf('coach')).toBe('coach');
    expect(tabIdOf('today')).toBe('today');
    expect(tabIdOf('players')).toBe('players');
    expect(tabIdOf('opponents')).toBeNull();
    expect(tabIdOf('settings')).toBeNull();
    expect(tabIdOf(undefined)).toBeNull();
    expect(tabIdOf(null)).toBeNull();
  });
});

describe('Settings screens (#485)', () => {
  it('names one path per screen, under /settings', () => {
    expect(Object.values(SETTINGS_SCREENS)).toEqual([
      '/settings/training',
      '/settings/training/repertoires',
      '/settings/profile',
      '/settings/sign-in',
      '/settings/chesscom',
      '/settings/coaches',
      '/settings/install',
      '/settings/export',
      '/settings/delete',
    ]);
  });

  it('takes an old one-page link to its screen', () => {
    expect(settingsScreenOfHash('#training')).toBe('/settings/training');
    expect(settingsScreenOfHash('#coaches')).toBe('/settings/coaches');
    expect(settingsScreenOfHash('#account')).toBeNull();
    expect(settingsScreenOfHash('')).toBeNull();
  });
});

describe('coachPlayerPath', () => {
  it('is the coach dashboard player page for the id, encoded', () => {
    expect(coachPlayerPath('p1')).toBe('/coach/students/p1');
    expect(coachPlayerPath('a/b')).toBe('/coach/students/a%2Fb');
  });
});

describe('coachSharedRepertoirePath', () => {
  it('is the player page’s repertoire page for the ids, encoded', () => {
    expect(coachSharedRepertoirePath('p1', 'r1')).toBe(
      '/coach/students/p1/repertoires/r1',
    );
    expect(coachSharedRepertoirePath('a/b', 'c d')).toBe(
      '/coach/students/a%2Fb/repertoires/c%20d',
    );
  });
});

describe('coachProgressPath', () => {
  it('is the player page’s progress page for the ids, encoded', () => {
    expect(coachProgressPath('p1', 'r1')).toBe(
      '/coach/students/p1/progress/r1',
    );
    expect(coachProgressPath('a/b', 'c d')).toBe(
      '/coach/students/a%2Fb/progress/c%20d',
    );
  });
});

describe('coachGroupPath', () => {
  it('is the coach dashboard group page for the id, encoded', () => {
    expect(coachGroupPath('g1')).toBe('/coach/groups/g1');
    expect(coachGroupPath('a b')).toBe('/coach/groups/a%20b');
  });
});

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

describe('games routes (#434)', () => {
  it('names the Games tab and its import page', () => {
    expect(ROUTES.games).toBe('/games');
    expect(ROUTES.gamesImport).toBe('/games/import');
  });

  it('names the Players tab, its own top-level page (R-309)', () => {
    expect(ROUTES.players).toBe('/players');
  });

  it('gamePath is /games/ followed by the id as one path segment', () => {
    expect(gamePath('abc-1')).toBe('/games/abc-1');
    expect(gamePath('a/b?c')).toBe('/games/a%2Fb%3Fc');
  });
});

describe('readGamesQuery', () => {
  it('defaults to no filter, no search, the first page', () => {
    expect(readGamesQuery({})).toEqual(ALL_GAMES);
    expect(ALL_GAMES).toEqual({
      side: null,
      outcome: null,
      q: null,
      opening: null,
      played: null,
      speed: null,
      page: 1,
    });
  });

  it('reads the side, the result, the search, the opening, the speed and the page', () => {
    expect(
      readGamesQuery({
        side: 'black',
        result: 'loss',
        q: ' najdorf ',
        opening: 'Sicilian Defense',
        played: 'online',
        speed: 'blitz',
        page: '3',
      }),
    ).toEqual({
      side: 'black',
      outcome: 'loss',
      q: 'najdorf',
      opening: 'Sicilian Defense',
      played: 'online',
      speed: 'blitz',
      page: 3,
    });
  });

  it.each(GAME_SPEEDS)('reads the speed %s (R-313)', (speed) => {
    expect(readGamesQuery({ speed }).speed).toBe(speed);
  });

  it('takes the first of a repeated param', () => {
    expect(
      readGamesQuery({
        side: ['white', 'black'],
        result: ['draw', 'win'],
        q: ['a', 'b'],
        opening: ['Italian Game', 'x'],
        played: ['otb', 'online'],
        speed: ['rapid', 'bullet'],
        page: ['2', '5'],
      }),
    ).toEqual({
      side: 'white',
      outcome: 'draw',
      q: 'a',
      opening: 'Italian Game',
      played: 'otb',
      speed: 'rapid',
      page: 2,
    });
  });

  it('takes a search of the longest length and drops a longer one', () => {
    const longest = 'a'.repeat(GAMES_SEARCH_MAX);
    expect(readGamesQuery({ q: longest }).q).toBe(longest);
    expect(readGamesQuery({ q: `${longest}a` }).q).toBeNull();
  });

  it.each([
    [{ side: 'green' }],
    [{ result: 'won' }],
    [{ page: '0' }],
    [{ page: '201' }],
    [{ page: '2.5' }],
    [{ page: 'x' }],
    [{ q: '' }],
    [{ q: '   ' }],
    [{ opening: ' ' }],
    [{ opening: 'x'.repeat(201) }],
    [{ played: 'broadcast' }],
    [{ speed: 'hyper' }],
    [{ speed: 'Blitz' }],
  ])('falls back on a bad value (%j)', (params) => {
    expect(readGamesQuery(params)).toEqual(ALL_GAMES);
  });
});

describe('gamesListPath', () => {
  it('leaves the defaults out', () => {
    expect(gamesListPath(ALL_GAMES)).toBe('/games');
  });

  it('builds each filter', () => {
    expect(gamesListPath({ ...ALL_GAMES, side: 'white' })).toBe(
      '/games?side=white',
    );
    expect(gamesListPath({ ...ALL_GAMES, outcome: 'draw' })).toBe(
      '/games?result=draw',
    );
    expect(gamesListPath({ ...ALL_GAMES, page: 4 })).toBe('/games?page=4');
    expect(gamesListPath({ ...ALL_GAMES, played: 'otb' })).toBe(
      '/games?played=otb',
    );
    expect(gamesListPath({ ...ALL_GAMES, speed: 'classical' })).toBe(
      '/games?speed=classical',
    );
    expect(gamesListPath({ ...ALL_GAMES, q: 'B90' })).toBe('/games?q=B90');
    expect(gamesListPath({ ...ALL_GAMES, opening: 'Italian Game' })).toBe(
      '/games?opening=Italian+Game',
    );
    expect(
      gamesListPath({ ...ALL_GAMES, side: 'black', outcome: 'win', page: 2 }),
    ).toBe('/games?side=black&result=win&page=2');
  });

  it('names the params the forms send', () => {
    expect(GAMES_PARAMS).toEqual({
      q: 'q',
      side: 'side',
      outcome: 'result',
      opening: 'opening',
      played: 'played',
      speed: 'speed',
    });
  });

  it('round-trips through readGamesQuery', () => {
    const q = {
      side: 'black',
      outcome: 'loss',
      q: '100% & more',
      opening: 'Sicilian Defense',
      played: 'online',
      speed: 'correspondence',
      page: 7,
    } as const;
    const params = new URL(gamesListPath(q), 'http://localhost').searchParams;
    expect(readGamesQuery(Object.fromEntries(params))).toEqual(q);
  });
});

describe('addGamesPath and readAddGamesFrom (#484)', () => {
  it('names the field to focus, and reads it back', () => {
    expect(addGamesPath('file')).toBe('/games/import?from=file');
    expect(addGamesPath('paste')).toBe('/games/import?from=paste');
    expect(readAddGamesFrom({ from: 'paste' })).toBe('paste');
    expect(readAddGamesFrom({ from: ['file', 'paste'] })).toBe('file');
  });

  it.each([[{}], [{ from: 'lichess' }], [{ from: '' }]])(
    'reads no field for %j',
    (params) => {
      expect(readAddGamesFrom(params)).toBeNull();
    },
  );
});

describe('accountDeletedRoute', () => {
  it('is sign-in saying the account was deleted', () => {
    expect(accountDeletedRoute).toBe('/sign-in?deleted=1');
  });
});

describe('repertoireDeletedRoute', () => {
  it('is the repertoire list, told a repertoire was deleted', () => {
    expect(repertoireDeletedRoute).toBe('/repertoires?deleted=1');
  });
});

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

  it('reads back who an accepted invite linked with, a single value each', () => {
    expect(readLinkedQuery(queryOf(acceptedInvitePath('c1', 'g1')))).toEqual({
      coachId: 'c1',
      groupId: 'g1',
    });
    expect(readLinkedQuery(queryOf(acceptedInvitePath('c1', null)))).toEqual({
      coachId: 'c1',
      groupId: undefined,
    });
    // A repeated param names no one (the address is not to be trusted).
    expect(readLinkedQuery({ linked: ['c1', 'c2'], group: ['g1'] })).toEqual({
      coachId: undefined,
      groupId: undefined,
    });
    expect(readLinkedQuery({})).toEqual({
      coachId: undefined,
      groupId: undefined,
    });
  });

  it('reads Settings’ tab and provider error, the first of a repeated one', () => {
    expect(readSettingsQuery(queryOf(settingsPath('coach')))).toEqual({
      from: 'coach',
      error: undefined,
    });
    expect(
      readSettingsQuery({ from: ['games', 'coach'], error: 'link_failed' }),
    ).toEqual({ from: 'games', error: 'link_failed' });
    expect(readSettingsQuery({})).toEqual({
      from: undefined,
      error: undefined,
    });
  });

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

    it('ignores a line, as learning starts at variation scope only (R-272)', () => {
      expect(
        readTrainingQuery({ mode: 'learn', r: ID, variation: 'c1', line: '0' })
          .focus,
      ).toEqual({ repertoireId: ID, variationId: 'c1' });
    });
  });

  it('reads the repertoire an import was opened from', () => {
    expect(readImportQuery(queryOf(importIntoRoute('r 1')))).toEqual({
      into: 'r 1',
    });
    expect(readImportQuery({ i: ['r1'] })).toEqual({ into: undefined });
    expect(readImportQuery({})).toEqual({ into: undefined });
  });
});
