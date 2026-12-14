// R-317 (#480): an assignment with a deadline says when the player would
// finish learning it late at their pace, on its Today card and its page,
// with one tap that raises its own variations a day just enough. Rimantas
// assigns his eight Italian lines to Rokas with a deadline three days on:
// at one variation a day, learned from today, the eighth comes four days
// after it; two a day finishes on the deadline day.
import { expect, type BrowserContext } from '@playwright/test';
import {
  COACH,
  ROKAS,
  coachReady,
  playerAccepts,
  type Cast,
} from './support/assignment-people';
import {
  assignTo,
  fixture,
  importRepertoire,
  vilniusDay,
} from './support/assignments';
import { createInvite } from './support/coaching';
import { en, test } from './support/journey';
import { SETTINGS_SCREEN, openScreen } from './support/settings';
import { todayRow } from './support/today';

const ITALIAN = 'Itališkoji partija';
/** Rokas's eight Italian lines (docs/personas/u1400.md), White. */
const ITALIAN_PGN = fixture('italiskoji.pgn');

const LATE = 'At this pace you finish about 4 days after the deadline.';
const RAISE = 'Raise to 2 variations a day';

test(`R-317: a late deadline says so on the card and the page, and one tap raises the pace`, async ({
  page: coach,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const devices: BrowserContext[] = [];
  const cast: Cast = { messages: en, browser, request, devices };
  try {
    await coachReady(coach, cast);
    const link = await createInvite(coach, en);
    const rokas = await playerAccepts(cast, { link, name: ROKAS });
    await importRepertoire(coach, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    await assignTo(coach, en, { target: ROKAS, deadline: vilniusDay(3) });
    // The coach's own screens say nothing new.
    await expect(coach.getByText(LATE)).toHaveCount(0);

    await rokas.reload();
    const card = todayRow(rokas, en, ITALIAN);
    await expect(card.getByText(LATE, { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: RAISE })).toBeVisible();

    await rokas.getByRole('link', { name: ITALIAN, exact: true }).click();
    await expect(rokas).toHaveURL(/\/repertoires\/assigned\/[0-9a-f-]{36}$/);
    await expect(rokas.getByText(LATE, { exact: true }).first()).toBeVisible();

    await rokas.goto('/');
    await card.getByRole('button', { name: RAISE }).click();
    await expect(card.getByText(LATE, { exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: RAISE })).toHaveCount(0);
    await expect(card.getByText(COACH, { exact: true })).toBeVisible();

    // The raise is the repertoire's own number on the Per repertoire screen.
    const limits = await openScreen(rokas, SETTINGS_SCREEN.repertoireLimits);
    await expect(
      limits.getByRole('spinbutton', { name: new RegExp(`^${ITALIAN}`) }),
    ).toHaveValue('2');
  } finally {
    for (const device of devices) await device.close();
  }
});
