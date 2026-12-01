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
/** The coach's five Caro-Kann lines (Black, docs/personas/coach.md). */
export const KARO_KAN_PGN = fixture('karo-kan.pgn');

export const italian = bookOf(ITALIAN_PGN, 'white', ITALIAN);
export const catalan = bookOf(CATALAN_PGN, 'white', CATALAN);
export const backlog = bookOf(BACKLOG_PGN, 'white', BACKLOG);
export const karoKan = bookOf(KARO_KAN_PGN, 'black', KARO_KAN);
export const longChapter = bookOf(LONG_CHAPTER_PGN, 'white', LONG_CHAPTER);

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

/** A new Rokas with eight new moves a day and the Italian imported; his email. */
export async function rokasWithItalian(
  page: Page,
  request: APIRequestContext,
): Promise<string> {
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  // Five chapters a day (R-269), so the day's allowance never stops a
  // journey; qa rewrites these journeys for chapters in Task 10.
  await setTrainingLimits(page, en, { chaptersPerDay: 5 });
  await importRepertoire(page, en, {
    file: ITALIAN_PGN,
    side: 'white',
    name: ITALIAN,
  });
  return email;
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

/** On the Italian's page: learns its first line, typed, to the done summary. */
export async function learnPianissimo(drill: Drill): Promise<Asked[]> {
  const { page } = drill;
  await trainLink(page, en, 'learn', 8).click();
  await expect(page).toHaveURL(/\/training\?mode=learn&r=/);
  await expectCounter(page, 0, 8);
  const asked = await drillToDone(drill);
  await expect(stat(page, en.training.done.learned)).toHaveText('8');
  return asked;
}
