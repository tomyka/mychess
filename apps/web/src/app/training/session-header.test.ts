import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { LOCALE, MESSAGES } from '../../i18n/catalogue';
import type { TrainingData } from '../../lib/training-data';
import { sessionHeader, type HeaderScope } from './session-header';

// The catalogue's words, as the screen reads them.
const t = createTranslator({
  locale: LOCALE,
  messages: MESSAGES,
  namespace: 'training',
});

const CARO_ID = 'caro';
const LONDON_ID = 'london';

const entries: TrainingData['entries'] = [
  {
    id: CARO_ID,
    name: 'Caro-Kann',
    side: 'black',
    kind: 'own',
    paused: false,
    variationTitles: { main: 'Main line' },
    graph: graphOf(LONDON),
  },
  {
    id: LONDON_ID,
    name: 'London',
    side: 'white',
    kind: 'assigned',
    coachName: 'Coach',
    paused: false,
    variationTitles: {},
    graph: graphOf(LONDON),
  },
];

const scope = (
  mode: TrainingData['mode'],
  scopedId: string | null = null,
): HeaderScope => ({ data: { mode, entries }, scopedId });

const CARO_MAIN = { repertoireId: CARO_ID, variationId: 'main' };

describe('sessionHeader (R-224)', () => {
  it('titles practice Practice, scoped or not, its line naming the repertoire (R-320)', () => {
    const practice = {
      title: 'Practice',
      context: {
        text: 'Caro-Kann (Black) · Main line',
        name: 'Caro-Kann',
        side: '(Black)',
        variation: 'Main line',
      },
    };
    expect(sessionHeader(scope('practice', CARO_ID), CARO_MAIN, t)).toEqual(
      practice,
    );
    expect(sessionHeader(scope('practice'), CARO_MAIN, t)).toEqual(practice);
  });
  it('titles a self-test Test, scoped or not, its line naming the repertoire (R-321)', () => {
    const header = sessionHeader(scope('test', CARO_ID), CARO_MAIN, t);
    expect(header.title).toBe('Test');
    expect(header.context?.name).toBe('Caro-Kann');
    expect(sessionHeader(scope('test'), CARO_MAIN, t)).toEqual(header);
  });
  it('titles a prep check Prep check, its line naming the repertoire (R-326)', () => {
    const header = sessionHeader(
      {
        data: { mode: 'test', entries, prep: { side: 'black', items: [] } },
        scopedId: null,
      },
      CARO_MAIN,
      t,
    );
    expect(header.title).toBe('Prep check');
    expect(header.context?.name).toBe('Caro-Kann');
  });
  it('titles a session over every repertoire by its name, the item under it in parts', () => {
    expect(sessionHeader(scope('review'), CARO_MAIN, t)).toEqual({
      title: "Today's review",
      context: {
        text: 'Caro-Kann (Black) · Main line',
        name: 'Caro-Kann',
        side: '(Black)',
        variation: 'Main line',
      },
    });
    expect(sessionHeader(scope('learn'), CARO_MAIN, t).title).toBe(
      'Learn new moves',
    );
  });

  it('titles a scoped session by its repertoire, the side and variation under it', () => {
    expect(sessionHeader(scope('review', CARO_ID), CARO_MAIN, t)).toEqual({
      title: 'Caro-Kann',
      context: {
        text: 'Black · Main line',
        name: null,
        side: 'Black',
        variation: 'Main line',
      },
    });
  });

  it('titles a session scoped to no repertoire it trains by its mode', () => {
    expect(sessionHeader(scope('review', 'gone'), undefined, t).title).toBe(
      "Today's review",
    );
  });

  it('has no context line without an item, or for an item of no known repertoire', () => {
    expect(sessionHeader(scope('review'), undefined, t)).toEqual({
      title: "Today's review",
      context: null,
    });
    const unknown = { repertoireId: 'gone', variationId: 'main' };
    expect(sessionHeader(scope('review'), unknown, t).context).toBeNull();
    const none = { repertoireId: undefined, variationId: 'main' };
    expect(sessionHeader(scope('review'), none, t).context).toBeNull();
  });

  it('leaves out a variation the line has none of, or the entry has no title for', () => {
    const plain = {
      text: 'Caro-Kann (Black)',
      name: 'Caro-Kann',
      side: '(Black)',
      variation: null,
    };
    const noVariation = { repertoireId: CARO_ID, variationId: undefined };
    expect(sessionHeader(scope('review'), noVariation, t).context).toEqual(
      plain,
    );
    const untitled = { repertoireId: CARO_ID, variationId: 'c9' };
    expect(sessionHeader(scope('review'), untitled, t).context).toEqual(plain);
  });

  it('names the side in its own words for a white item', () => {
    const london = { repertoireId: LONDON_ID, variationId: undefined };
    expect(sessionHeader(scope('learn', LONDON_ID), london, t)).toEqual({
      title: 'London',
      context: { text: 'White', name: null, side: 'White', variation: null },
    });
  });
});
