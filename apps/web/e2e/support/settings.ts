// Settings' screens for the E2E journeys (#485): the list leads to one
// screen per job, each its own page with one Save.
import { expect, type Locator, type Page } from '@playwright/test';
import type { Messages } from './journey';

/** Settings' screens by their path. */
export const SETTINGS_SCREEN = {
  training: '/settings/training',
  repertoireLimits: '/settings/training/repertoires',
  profile: '/settings/profile',
  signIn: '/settings/sign-in',
  coaches: '/settings/coaches',
  export: '/settings/export',
  delete: '/settings/delete',
} as const;

/** The open screen's own content: its page's main landmark. */
export const screen = (page: Page): Locator => page.getByRole('main');

/** Opens `path` and returns its screen. */
export async function openScreen(
  page: Page,
  path: (typeof SETTINGS_SCREEN)[keyof typeof SETTINGS_SCREEN],
): Promise<Locator> {
  await page.goto(path);
  return screen(page);
}

/** On the Training screen, the Fine-tune numbers fold opened. */
async function openFineTune(card: Locator, messages: Messages): Promise<void> {
  const fold = card.locator('details');
  if ((await fold.getAttribute('open')) !== null) return;
  // The summary's text starts with its chevron, so it is matched by part.
  await card
    .locator('summary', { hasText: messages.settings.training.fineTune })
    .click();
  await expect(fold).toHaveAttribute('open', '');
}

/** The Training screen with its numbers in view. */
export async function openTrainingNumbers(
  page: Page,
  messages: Messages,
): Promise<Locator> {
  const card = await openScreen(page, SETTINGS_SCREEN.training);
  await openFineTune(card, messages);
  return card;
}
