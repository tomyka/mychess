// The app shell (#381, R-218): the tabs reach every area, an inner page
// names its parent and leads back to it, and a drill runs without the tabs.
import { expect } from '@playwright/test';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { fromAccountMenu, mainNav, openTab } from './support/nav';
import { switchOnCoachMode } from './support/coaching';
import { boxOf } from './support/page-layout';
import { createRepertoire } from './support/repertoires';
import { expectSheetShape } from './support/sheet';

test(
  'R-218: the tabs reach every area, an inner page leads back up, and a drill has no tabs',
  { tag: '@mobile' },
  async ({ page, request }) => {
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    const nav = mainNav(page, en);
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: en.nav.today })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await openTab(page, en, 'repertoires');
    await expect(page).toHaveURL(/\/repertoires$/);
    await page.getByRole('link', { name: en.repertoires.list.import }).click();
    await expect(page).toHaveURL(/\/repertoires\/import$/);
    await expect(nav).toBeVisible();
    await page
      .getByRole('link', {
        name: format(en.nav.back, { parent: en.nav.repertoires }),
      })
      .click();
    await expect(page).toHaveURL(/\/repertoires$/);

    // A board page is an inner page too: it keeps the tabs and leads back.
    await createRepertoire(page, en, {
      name: 'Londono sistema',
      side: 'white',
    });
    await expect(nav).toBeVisible();
    await page
      .getByRole('link', {
        name: format(en.nav.back, { parent: en.nav.repertoires }),
      })
      .click();
    await expect(page).toHaveURL(/\/repertoires$/);

    // A player without Coach mode has no Coach tab.
    await openTab(page, en, 'games');
    await expect(page).toHaveURL(/\/games$/);
    await expect(nav.getByRole('link', { name: en.nav.coach })).toHaveCount(0);

    await page.goto('/training?mode=review');
    await expect(nav).toHaveCount(0);
  },
);

test(
  '#381 part 6: the account menu shows the email, is a bottom sheet on a phone, and its Settings leads back to the tab it was opened on',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    const name = 'Gabija Navickaitė';
    const email = await newOnboardedAccount(page, request, name);
    await openTab(page, en, 'repertoires');
    await expect(page).toHaveURL(/\/repertoires$/u);

    const avatar = page.getByRole('button', { name: en.nav.account.open });
    await avatar.click();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    // On a phone a sheet named by the display name, closed by Close; on a
    // desktop a dropdown, which Escape closes.
    const sheet = page.getByRole('dialog', { name });
    if (isMobile) {
      await expectSheetShape(page, sheet, true);
      await sheet
        .getByRole('button', { name: en.nav.account.close, exact: true })
        .click();
      await expect(sheet).toBeHidden();
    } else {
      await expect(sheet).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByText(email, { exact: true })).toBeHidden();
    }

    await fromAccountMenu(page, en, 'settings');
    await expect(page).toHaveURL(/\/settings\?from=repertoires$/u);
    await page
      .getByRole('link', {
        name: format(en.nav.back, { parent: en.nav.repertoires }),
      })
      .click();
    await expect(page).toHaveURL(/\/repertoires$/u);
  },
);

test(
  'R-309: a coach’s five tabs fit a 360px phone, each label whole',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.skip(!isMobile, 'the bottom bar is the phone layout');
    await page.setViewportSize({ width: 360, height: 740 });
    await newOnboardedAccount(page, request, 'Daiva Kazlauskienė');
    await switchOnCoachMode(page, en);
    await page.goto('/');
    const nav = mainNav(page, en);
    const links = nav.getByRole('link');
    await expect(links).toHaveText([
      /^Today/u,
      en.nav.repertoires,
      en.nav.games,
      en.nav.players,
      en.nav.coach,
    ]);
    const bar = await boxOf(nav);
    expect(bar.left).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeLessThanOrEqual(360);
    let previous = bar.left;
    for (const link of await links.all()) {
      const box = await boxOf(link);
      expect(box.left).toBeGreaterThanOrEqual(previous);
      expect(box.right).toBeLessThanOrEqual(bar.right);
      previous = box.right;
      // The label is not cut: its text is no wider than its box.
      const clipped = await link.evaluate(
        (el) => el.scrollWidth > el.clientWidth,
      );
      expect(clipped).toBe(false);
    }
    const sizes = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(sizes.scrollWidth).toBe(sizes.clientWidth);
  },
);
