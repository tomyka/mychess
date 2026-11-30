// Today (#381 part 2) as a player reads it: the hero card headed "Today's
// review" and the list "My repertoires", one repertoire card per repertoire
// the player trains, own and assigned (R-221, R-222, R-244).
import { expect, type Locator, type Page } from '@playwright/test';
import { format, type Messages } from './journey';
import { anyCount, repertoireCard } from './repertoires';

/** Today's hero card, named "Today's review" in every state. */
export const today = (page: Page, messages: Messages): Locator =>
  page.getByRole('region', { name: messages.training.today.title });

/** On Today: the hero shows `count` due and about `minutes` (8 s a move, rounded up). */
export async function expectDue(
  page: Page,
  messages: Messages,
  count: number,
): Promise<void> {
  const hero = today(page, messages);
  const text = (message: string, values: Record<string, string>): Locator =>
    hero.getByText(format(message, values), { exact: true });
  await expect(
    text(messages.today.dueCount, { count: String(count) }),
  ).toBeVisible();
  await expect(
    text(messages.today.minutes, {
      minutes: String(Math.ceil((count * 8) / 60)),
    }),
  ).toBeVisible();
}

/** From Today, starts today's review of every repertoire. */
export async function startTodayReview(
  page: Page,
  messages: Messages,
): Promise<void> {
  await today(page, messages)
    .getByRole('link', { name: messages.training.today.start, exact: true })
    .click();
  await expect(page).toHaveURL(/\/training\?mode=review$/);
}

/** Today's list "My repertoires" (absent in the empty state). */
export const todayList = (page: Page, messages: Messages): Locator =>
  page.getByRole('region', { name: messages.today.repertoires });

/** The card of `name` in Today's list. */
export const todayRow = (
  page: Page,
  messages: Messages,
  name: string,
): Locator => repertoireCard(todayList(page, messages), name);

/**
 * A card's one button (R-243): "Review n", or "Learn n new" with any count
 * when no `review` count is given.
 */
export const rowAction = (
  row: Locator,
  messages: Messages,
  review?: number,
): Locator =>
  row.getByRole('link', {
    name:
      review === undefined
        ? anyCount(messages.repertoireCard.learnNew)
        : format(messages.repertoireCard.review, { count: String(review) }),
    exact: true,
  });
