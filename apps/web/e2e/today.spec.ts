// Today (#381 part 2, R-221, R-222): a new player's empty hero, then the
// learn hero and the card of the repertoire they import (R-244), whose
// Learn 1 chapter trains that repertoire's next chapter alone (R-273);
// the tab bar stays on Today.
import { expect, type Page } from '@playwright/test';
import { learnPath } from '../src/lib/routes';
import { importRepertoire } from './support/assignments';
import { en, newOnboardedAccount, test } from './support/journey';
import { mainNav } from './support/nav';
import { metaLine, openChapters, plural } from './support/repertoires';
import {
  drillToDone,
  expectCounter,
  ownKeys,
  setTrainingLimits,
} from './support/training';
import {
  ITALIAN,
  ITALIAN_PGN,
  italian,
  london,
  LONDON_FIRST,
  LONDON_SECOND,
  rokasWithLondon,
  startChapter,
} from './support/training-cast';
import { chapterIdsOf } from './support/training-db';
import { rowAction, today, todayList, todayRow } from './support/today';

/** The Italian's first chapter, the Pianissimo: eight White moves. */
const PIANISSIMO_MOVES = 8;

test(
  'Today: the empty hero, then an imported repertoire’s learn hero and row, whose Learn trains it',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(120_000);
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await page.goto('/');
    const hero = today(page, en);
    const nav = mainNav(page, en);
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: en.nav.today })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Nothing to train yet: a welcome, two ways to start, and no list.
    await expect(
      hero.getByText(en.today.welcome, { exact: true }),
    ).toBeVisible();
    await expect(
      hero.getByRole('link', { name: en.today.create, exact: true }),
    ).toBeVisible();
    await expect(
      hero.getByRole('link', { name: en.today.import, exact: true }),
    ).toBeVisible();
    await expect(todayList(page, en)).toHaveCount(0);

    const url = await importRepertoire(page, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    const id = /\/repertoires\/([0-9a-f-]{36})/.exec(url)?.[1] ?? '';
    await page.goto('/');
    // Nothing due, the day's chapter to learn: the Italian's first
    // (R-273).
    await expect(
      hero.getByText(en.training.today.nothingDue, { exact: true }),
    ).toBeVisible();
    const [first = ''] = await chapterIdsOf(id);
    await expect(
      hero.getByRole('link', { name: en.training.today.learn, exact: true }),
    ).toHaveAttribute('href', learnPath(id, { chapterId: first }));
    await expect(
      hero.getByRole('link', { name: en.training.today.start }),
    ).toHaveCount(0);
    // Its card: White, New with its size, and Learn N new, as many as the hero's.
    const row = todayRow(page, en, ITALIAN);
    await expect(metaLine(row, en, 'white')).toBeVisible();
    await expect(
      row.getByText(
        plural(en.standing.new, { count: ownKeys(italian).length }),
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    const action = rowAction(row, en);
    await expect(action).toHaveText(en.repertoireCard.learnChapter);
    // It learns the repertoire's next chapter, the first, with its eight
    // moves (R-273).
    await action.click();
    await expect(page).toHaveURL(`/training?mode=learn&r=${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ITALIAN);
    await expectCounter(page, 0, PIANISSIMO_MOVES);
  },
);

test(
  'R-273: Today’s Learn 1 chapter opens the repertoire’s next chapter: the one after a learned chapter',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(180_000);
    const { id } = await rokasWithLondon(page, request);
    const [, second = ''] = await chapterIdsOf(id);
    const secondTitle = await chapterTitleAt(page, 1);
    // The first chapter learned today; a second chapter a day.
    await startChapter(page, 0, LONDON_FIRST);
    await drillToDone({ page, messages: en, books: [london], isMobile });
    await setTrainingLimits(page, en, { chaptersPerDay: 2 });
    await page.goto('/');
    const learn = today(page, en).getByRole('link', {
      name: en.training.today.learn,
      exact: true,
    });
    await expect(learn).toHaveAttribute(
      'href',
      learnPath(id, { chapterId: second }),
    );
    await learn.click();
    await expect(page).toHaveURL(learnPath(id, { chapterId: second }));
    await expectCounter(page, 0, LONDON_SECOND);
    await expect(
      page
        .getByRole('heading', { level: 1 })
        .locator('xpath=following-sibling::p'),
    ).toContainText(secondTitle);
  },
);

/** The title of the chapter list's row `index` (from 0), as the page titles it. */
async function chapterTitleAt(page: Page, index: number): Promise<string> {
  const list = await openChapters(page);
  const row = list.getByRole('listitem').nth(index).getByRole('button').first();
  return (await row.getAttribute('aria-label')) ?? '';
}
