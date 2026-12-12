// D-M1-6 (docs/personas/2000plus.md): Dovydas, a player linked to his
// coach Rimantas, switches Coach mode on and invites two students of his
// own (Q25: one account, coach is a capability). The students are fresh
// accounts (not seeded in M1, docs/personas/README.md). His Coach area
// holds his students only, his My coaches his coach only; the students
// see Dovydas as their coach, not Rimantas, and Rimantas does not see them.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import {
  COACH,
  DOVYDAS,
  coachReady,
  playerAccepts,
  type Cast,
} from './support/assignment-people';
import {
  acceptInvite,
  createInvite,
  expectInviteFrom,
  switchOnCoachMode,
} from './support/coaching';
import { en, newDevice, newOnboardedAccount, test } from './support/journey';

/** Dovydas's two students, placeholders of the journey's own. */
const STUDENTS = ['Mokinys Pirmasis', 'Mokinė Antroji'] as const;

/** My coaches' entry for `name` (a level-3 heading per coach). */
const coachEntry = (page: Page, name: string) =>
  page.getByRole('heading', { level: 3, name, exact: true });

/** A player's link on the coach dashboard. */
const playerLink = (page: Page, name: string) =>
  page.getByRole('link', { name, exact: true });

/** A new student who accepts Dovydas's personal invite `link`. */
async function studentAccepts(
  cast: Cast,
  { link, name }: { link: string; name: string },
): Promise<Page> {
  const context: BrowserContext = await newDevice(cast.browser);
  cast.devices.push(context);
  const page = await context.newPage();
  await newOnboardedAccount(page, cast.request, name);
  await page.goto(link);
  await expectInviteFrom(page, cast.messages, { coach: DOVYDAS });
  await acceptInvite(page, cast.messages);
  return page;
}

/** On `page`'s My coaches: `coach` listed, `other` not. */
async function expectMyCoach(
  page: Page,
  { coach, other }: { coach: string; other: string },
): Promise<void> {
  await page.goto('/settings/coaches');
  await expect(coachEntry(page, coach)).toBeVisible();
  await expect(coachEntry(page, other)).toHaveCount(0);
}

test('D-M1-6: Dovydas, coached by Rimantas, turns Coach mode on and invites two students; the two roles do not mix', async ({
  page: rimantas,
  request,
  browser,
}) => {
  test.setTimeout(300_000);
  const devices: BrowserContext[] = [];
  const cast: Cast = { messages: en, browser, request, devices };
  try {
    await coachReady(rimantas, cast);
    const dovydas = await playerAccepts(cast, {
      link: await createInvite(rimantas, en),
      name: DOVYDAS,
    });

    await switchOnCoachMode(dovydas, en);
    const students: Page[] = [];
    for (const name of STUDENTS) {
      await dovydas.goto('/coach');
      const link = await createInvite(dovydas, en);
      students.push(await studentAccepts(cast, { link, name }));
    }

    // His Coach area: his students, never his own coach.
    await dovydas.goto('/coach');
    for (const name of STUDENTS)
      await expect(playerLink(dovydas, name)).toBeVisible();
    await expect(playerLink(dovydas, COACH)).toHaveCount(0);
    // His player area: Rimantas is his coach; the students are not.
    await expectMyCoach(dovydas, { coach: COACH, other: STUDENTS[0] });
    await expect(coachEntry(dovydas, STUDENTS[1])).toHaveCount(0);
    // Each student's coach is Dovydas, not Rimantas.
    for (const student of students)
      await expectMyCoach(student, { coach: DOVYDAS, other: COACH });
    // Rimantas has Dovydas as a player, and not Dovydas's students.
    await rimantas.goto('/coach');
    await expect(playerLink(rimantas, DOVYDAS)).toBeVisible();
    for (const name of STUDENTS)
      await expect(playerLink(rimantas, name)).toHaveCount(0);
  } finally {
    for (const device of devices) await device.close();
  }
});
