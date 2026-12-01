// The S6 journeys' repertoires and the screens they pass through (plan
// Task D3): the PGN fixtures as the books a drill answers from, the
// repertoire page's train links, and the done
// summary. Today's hero and rows are in ./today.
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { fixture, importRepertoire } from './assignments';
import { chooseChapterAt } from './repertoires';
import { en, format, newOnboardedAccount, type Messages } from './journey';
import {
  bookOf,
  drillToDone,
  expectCounter,
  setTrainingLimits,
  type Asked,
  type Drill,
} from './training';

export const ITALIAN = 'Itališkoji partija';
export const CATALAN = 'Katalonų pradžia';
export const BACKLOG = 'Visas repertuaras';
export const KARO_KAN = 'Karo-Kan gynyba: pagrindai';
export const LONDON = 'Londono sistema';
const LONG_CHAPTER = 'Ilgas skyrius';

/**
 * Rokas's eight Italian lines (docs/personas/u1400.md): the Giuoco
 * Pianissimo first, then the Two Knights that transposes into it.
 */
export const ITALIAN_PGN = fixture('italiskoji.pgn');
/** Dovydas's four Catalan lines (docs/personas/2000plus.md). */
export const CATALAN_PGN = fixture('katalonu.pgn');
/**
 * A White repertoire of 14 lines after 1.d4 with 211 own moves, one
 * answer per position (generated, then proven legal by bookOf), for the
 * backlog journeys: Dovydas's real files are several times the persona's.
 */
export const BACKLOG_PGN = fixture('backlog.pgn');
/**
 * One chapter of Dovydas's (White, 1.b4): a 30-move main line with one
 * Black alternative at each move from 3... on, 144 moves in 29 lines
 * (generated with chess.js, proven legal by bookOf), long enough to
 * overflow the desktop move list written inline (R-254).
 */
const LONG_CHAPTER_PGN = fixture('ilgas-skyrius.pgn');
/**
 * Rokas's London cut to two chapters for chapter learning (R-269 to
 * R-271): against 1...d5 with 3...c5 as a second line (six White moves:
 * five on the main line, then 4.c3), then against the King's Indian
 * setup (three new White moves, 1.d4 being learned with the first).
 * Proven legal by bookOf.
 */
const LONDON_PGN = fixture('londono-skyriai.pgn');
/** The first chapter's new moves: the main line, then 4.c3. */
export const LONDON_FIRST = 6;
/** The first chapter's main line, learned before its second line. */
export const LONDON_MAIN_LINE = 5;
/** The second chapter's new moves once the first is learned. */
export const LONDON_SECOND = 3;
/** The coach's five Caro-Kann lines (Black, docs/personas/coach.md). */
export const KARO_KAN_PGN = fixture('karo-kan.pgn');

export const italian = bookOf(ITALIAN_PGN, 'white', ITALIAN);
export const catalan = bookOf(CATALAN_PGN, 'white', CATALAN);
export const backlog = bookOf(BACKLOG_PGN, 'white', BACKLOG);
export const karoKan = bookOf(KARO_KAN_PGN, 'black', KARO_KAN);
export const longChapter = bookOf(LONG_CHAPTER_PGN, 'white', LONG_CHAPTER);
export const london = bookOf(LONDON_PGN, 'white', LONDON);

/**
 * The repertoire page's "Review n" link (summary line) and the open
 * chapter's "Learn chapter (n)" (R-275; "Learn n today" is gone, R-272).
 */
export const trainLink = (
  page: Page,
  messages: Messages,
  kind: 'learn' | 'review',
  count: number,
): Locator =>
  page.getByRole('link', {
    name: format(
      kind === 'learn'
        ? messages.training.chapter.learn
        : messages.repertoires.summary.review,
      { count: String(count) },
    ),
    exact: true,
  });

/** A done summary's number under `label`. */
export const stat = (page: Page, label: string): Locator =>
  page.locator('dl > div').filter({ hasText: label }).locator('dd');

/** The arrow chessground draws for the move asked. */
export const arrow = (page: Page): Locator =>
  page.locator('cg-container svg.cg-shapes line');

/**
 * A new Rokas with five chapters a day (R-269, the most), so the day's
 * allowance never stops a journey, and the Italian imported; his email.
 */
export async function rokasWithItalian(
  page: Page,
  request: APIRequestContext,
): Promise<string> {
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await setTrainingLimits(page, en, { chaptersPerDay: 5 });
  await importRepertoire(page, en, {
    file: ITALIAN_PGN,
    side: 'white',
    name: ITALIAN,
  });
  return email;
}

/**
 * A new Rokas on the default chapters a day (R-269) with the two-chapter
 * London imported, on its page's chapter list; his email and its id.
 */
export async function rokasWithLondon(
  page: Page,
  request: APIRequestContext,
): Promise<{ email: string; id: string }> {
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  const url = await importRepertoire(page, en, {
    file: LONDON_PGN,
    side: 'white',
    name: LONDON,
  });
  const id = /\/repertoires\/([0-9a-f-]{36})/.exec(url)?.[1];
  if (id === undefined) throw new Error(`no repertoire id in ${url}`);
  // Its page as it opens, not the chapter the import links to.
  await page.goto(`/repertoires/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(LONDON);
  return { email, id };
}

/** Dovydas, new, with his long chapter imported, on its page. */
export async function dovydasWithLongChapter(
  page: Page,
  request: APIRequestContext,
): Promise<void> {
  await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  await importRepertoire(page, en, {
    file: LONG_CHAPTER_PGN,
    side: 'white',
    name: LONG_CHAPTER,
  });
}

/**
 * On a repertoire's page: opens its chapter `index` (from 0) and starts
 * learning it with Learn chapter (`count`) (R-272, R-275).
 */
export async function startChapter(
  page: Page,
  index: number,
  count: number,
): Promise<void> {
  await chooseChapterAt(page, index);
  await trainLink(page, en, 'learn', count).click();
  await expect(page).toHaveURL(/\/training\?mode=learn&r=.+&chapter=.+$/);
  await expectCounter(page, 0, count);
}

/**
 * On the Italian's page: learns its first chapter, the Pianissimo (one
 * line of eight White moves), played on the board, to the done summary.
 */
export async function learnPianissimo(drill: Drill): Promise<Asked[]> {
  const { page } = drill;
  await startChapter(page, 0, 8);
  const asked = await drillToDone(drill);
  await expect(stat(page, en.training.done.learned)).toHaveText('8');
  return asked;
}
