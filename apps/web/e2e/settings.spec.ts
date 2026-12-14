import { readFile } from 'node:fs/promises';
import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  COACH,
  ROKAS,
  coachReady,
  linkedPlayer,
  type Cast,
} from './support/assignment-people';
import { assignTo, fixture, importRepertoire } from './support/assignments';
import { createInvite } from './support/coaching';
import { linkIn, nextMailTo } from './support/mailpit';
import { expectSheetShape } from './support/sheet';
import {
  en,
  expectGreeting,
  format,
  freshEmail,
  newDevice,
  newOnboardedAccount,
  requestLink,
  signIn,
  test,
} from './support/journey';
import { fromAccountMenu } from './support/nav';
import { plural } from './support/repertoires';
import { openTrainingNumbers, screen } from './support/settings';

// The UI is English only and offers no language choice (#378).

/** From the account menu to settings. */
async function openSettings(page: Page): Promise<void> {
  await fromAccountMenu(page, en, 'settings');
  // The menu names the tab it was opened from (`?from=`, #381 part 6).
  await expect(page).toHaveURL(/\/settings(\?from=\w+)?$/u);
}

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Settings' list: a row per screen, Coach mode a switch (#485). */
const settingsList = (page: Page): Locator =>
  page.getByRole('navigation', { name: en.settings.title, exact: true });

/** In Settings' list, the row opening `label`'s screen: its name, then its value. */
const row = (page: Page, label: string): Locator =>
  settingsList(page).getByRole('link', {
    name: new RegExp(`^${escape(label)}`, 'u'),
  });

/** In settings: Profile opened from the list, a new display name saved, and back. */
async function rename(page: Page, name: string): Promise<void> {
  await row(page, en.settings.list.profile).click();
  await expect(page).toHaveURL(/\/settings\/profile(\?from=\w+)?$/u);
  const profile = screen(page);
  await profile
    .getByLabel(en.settings.profile.displayName, { exact: true })
    .fill(name);
  await profile
    .getByRole('button', { name: en.settings.profile.submit })
    .click();
  await expect(
    profile.getByRole('status').filter({ hasText: en.settings.saved }),
  ).toBeVisible();
  // Back leads to the list, where the row shows the new name.
  await page
    .getByRole('link', {
      name: format(en.nav.back, { parent: en.settings.title }),
    })
    .click();
  await expect(page).toHaveURL(/\/settings(\?from=\w+)?$/u);
  await expect(row(page, en.settings.list.profile)).toContainText(name);
}

test('settings offer no language choice; a changed name shows at once, in English', async ({
  page,
  request,
}) => {
  await newOnboardedAccount(page, request, 'Gabija');
  await openSettings(page);
  // The paces are radios too: no language choice is (R-217).
  await expect(page.locator('input[name="locale"]')).toHaveCount(0);

  await rename(page, 'Gabija N.');
  await page
    .getByRole('link', { name: format(en.nav.back, { parent: en.nav.today }) })
    .click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expectGreeting(page, en, 'Gabija N.');
});

test('G-M1-5: a name changed in settings greets the account on every device', async ({
  page,
  request,
  browser,
}) => {
  const email = await newOnboardedAccount(page, request, 'Gabija');
  await openSettings(page);
  await rename(page, 'Gabija N.');

  const other = await newDevice(browser);
  try {
    const phone = await other.newPage();
    await signIn(phone, request, en, email);
    await expect(phone).toHaveURL(/\/$/);
    await expect(phone.locator('html')).toHaveAttribute('lang', 'en');
    await expectGreeting(phone, en, 'Gabija N.');
  } finally {
    await other.close();
  }
});

test('D-M3-5 (S1 part): the export link downloads JSON with the account email', async ({
  page,
  request,
}) => {
  const email = await newOnboardedAccount(page, request, 'Dovydas');
  await openSettings(page);
  await row(page, en.settings.list.export).click();

  const downloading = page.waitForEvent('download');
  await page
    .getByRole('link', { name: en.settings.export.download, exact: true })
    .click();
  const download = await downloading;

  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const text = await readFile(await download.path(), 'utf8');
  const data: unknown = JSON.parse(text);
  expect(JSON.stringify(data)).toContain(email);
});

test('deleting needs the exact display name, mails a confirmation, and frees the email for a new account', async ({
  page,
  request,
}) => {
  const email = await newOnboardedAccount(page, request, 'Rokas P');
  await openSettings(page);
  // Delete account is the list's last row and its own screen (#485).
  await row(page, en.settings.list.delete).click();
  await expect(page).toHaveURL(/\/settings\/delete(\?from=\w+)?$/u);
  const typed = page.getByLabel(
    format(en.settings.delete.typeName, { name: 'Rokas P' }),
    { exact: true },
  );
  const confirm = page.getByRole('button', {
    name: en.settings.delete.confirm,
  });

  await expect(confirm).toBeDisabled();
  await typed.fill('Rokas');
  await expect(confirm).toBeDisabled();
  await typed.fill('Rokas P');
  await expect(confirm).toBeEnabled();

  const mail = await nextMailTo(request, email, async () => {
    await confirm.click();
    await expect(page).toHaveURL(/\/sign-in\?deleted=1$/);
  });
  expect(mail.Subject).toBe(en.mail.deleted.subject);
  await expect(page.getByRole('status')).toHaveText(en.signIn.deleted);

  // The old account is gone: the same email starts over at onboarding.
  const again = await requestLink(page, request, en, {
    typed: email,
    inbox: email,
  });
  await page.goto(linkIn(again.Text));
  await expect(page).toHaveURL(/\/welcome$/);
});

test(
  'an account that has not finished onboarding deletes itself by typing its email (R-86)',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    const email = freshEmail();
    await signIn(page, request, en, email);
    await expect(page).toHaveURL(/\/welcome$/);

    // The quiet link under the card opens the delete sheet, and the page
    // behind it does not move (finding 23).
    const heading = page.getByRole('heading', {
      level: 1,
      name: en.onboarding.title,
    });
    const open = page.getByRole('button', { name: en.settings.delete.open });
    // Scrolled into view first: the pace choice makes the card taller than a
    // phone, so the click itself would scroll the page.
    await open.scrollIntoViewIfNeeded();
    const before = await heading.boundingBox();
    await open.click();
    // A bottom sheet on a phone, a dialog on a desktop.
    const sheet = page.getByRole('dialog', { name: en.settings.delete.title });
    await expectSheetShape(page, sheet, isMobile);
    expect((await heading.boundingBox())?.y).toBe(before?.y);
    const typed = page.getByLabel(
      format(en.settings.delete.typeEmail, { email }),
      { exact: true },
    );
    const confirm = page.getByRole('button', {
      name: en.settings.delete.confirm,
    });
    await expect(confirm).toBeDisabled();
    await typed.fill('e2e-someone-else@mychess.test');
    await expect(confirm).toBeDisabled();
    await typed.fill(email.toUpperCase());
    await expect(confirm).toBeEnabled();

    const mail = await nextMailTo(request, email, async () => {
      await confirm.click();
      await expect(page).toHaveURL(/\/sign-in\?deleted=1$/);
    });
    expect(mail.Subject).toBe(en.mail.deleted.subject);
  },
);

/** Rokas's Italian (docs/personas/u1400.md), as assignments.spec.ts imports it. */
const ITALIAN = 'Itališkoji partija';

/** Settings' rows in order (#485); Install the app shows only where offered. */
const ROW_ORDER = [
  en.settings.list.training,
  en.settings.list.profile,
  en.settings.list.signIn,
  en.settings.list.chesscom,
  en.settings.list.coaches,
  en.settings.list.export,
  en.settings.list.delete,
];

/** The rows' names in order, each matched by its start (a row shows its value after). */
async function rowNames(page: Page): Promise<(string | undefined)[]> {
  const texts = await settingsList(page).getByRole('link').allInnerTexts();
  return texts
    .filter((text) => !text.startsWith(en.settings.list.install))
    .map((text) => ROW_ORDER.find((name) => text.startsWith(name)));
}

test(
  'R-237, #485: settings is a list of rows with their values; My coaches lists what the coach assigns',
  { tag: '@mobile' },
  async ({ page: coach, request, browser, isMobile }) => {
    test.setTimeout(240_000);
    const devices: BrowserContext[] = [];
    const cast: Cast = { messages: en, browser, request, devices };
    try {
      await coachReady(coach, cast);
      const rokas = await linkedPlayer(cast, {
        link: await createInvite(coach, en),
        name: ROKAS,
      });
      await importRepertoire(coach, en, {
        file: fixture('italiskoji.pgn'),
        side: 'white',
        name: ITALIAN,
      });
      await assignTo(coach, en, { target: ROKAS });

      const page = rokas.page;
      await page.goto('/');
      await openSettings(page);
      await expect.poll(() => rowNames(page)).toEqual(ROW_ORDER);
      const l = en.settings.list;
      await expect(row(page, l.training)).toContainText(
        format(l.trainingValue, {
          pace: en.training.settings.pace.steady.name,
          count: '20',
        }),
      );
      await expect(row(page, l.coaches)).toContainText(
        plural(l.coachesValue, { count: 1 }),
      );
      await expect(
        settingsList(page).getByRole('switch', { name: l.coachMode }),
      ).toHaveAttribute('aria-checked', 'false');
      // Two panes on a desktop: Training open beside the list.
      const beside = page.getByRole('region', { name: l.training });
      if (isMobile) await expect(beside).toBeHidden();
      else await expect(beside).toBeVisible();

      // My coaches: the coach, and under Assigned the Italian, no deadline.
      await row(page, l.coaches).click();
      await expect(page).toHaveURL(/\/settings\/coaches(\?from=\w+)?$/u);
      const t = en.settings.myCoaches;
      const coaches = screen(page);
      await expect(
        coaches.getByRole('heading', { level: 3, name: COACH, exact: true }),
      ).toBeVisible();
      const assigned = coaches
        .getByRole('list', { name: t.assigned, exact: true })
        .getByRole('listitem');
      await expect(assigned).toHaveCount(1);
      await expect(assigned.getByText(ITALIAN, { exact: true })).toBeVisible();
      await expect(
        assigned.getByText(en.coach.status.noDeadline, { exact: true }),
      ).toBeVisible();
      // On a desktop the list stays beside the screen, its row current.
      if (!isMobile)
        await expect(row(page, l.coaches)).toHaveAttribute(
          'aria-current',
          'page',
        );
    } finally {
      for (const device of devices) await device.close();
    }
  },
);

test(
  '#485: an old Settings link opens its screen',
  { tag: '@mobile' },
  async ({ page, request }) => {
    await newOnboardedAccount(page, request, 'Austėja Žukauskaitė');
    await page.goto('/settings#coaches');
    await expect(page).toHaveURL(/\/settings\/coaches$/u);
    await expect(
      page.getByRole('heading', { level: 1, name: en.settings.list.coaches }),
    ).toBeVisible();
    await page.goto('/settings#training');
    await expect(page).toHaveURL(/\/settings\/training$/u);
  },
);

test('R-269: Variations a day (default) starts at 1, saves 2, and refuses 6 with its reason', async ({
  page,
  request,
}) => {
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  const t = en.training.settings;
  const card = await openTrainingNumbers(page, en);
  const field = card.getByLabel(t.variationsPerDayLabel, { exact: true });
  const save = card.getByRole('button', { name: t.submit, exact: true });
  await expect(field).toHaveValue('1');
  await expect(field).toHaveAccessibleDescription(t.variationsPerDayHint);
  await field.fill('2');
  await save.click();
  await expect(
    card.getByText(en.settings.saved, { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(field).toHaveValue('2');
  // Over the most, 5: refused, the field marked, the reason said; the
  // Fine-tune fold opens on it (#485).
  await openTrainingNumbers(page, en);
  await field.fill('6');
  await save.click();
  await expect(
    card.getByText(t.variationsPerDay, { exact: true }),
  ).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(card.locator('details')).toHaveAttribute('open', '');
  await page.reload();
  await expect(field).toHaveValue('2');
});
