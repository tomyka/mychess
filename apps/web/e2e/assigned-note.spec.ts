// U1-M1-6 (docs/personas/u1400.md): on the Italian his coach assigned,
// Rokas cannot change a move: the board refuses one the variation lacks
// and offers his own copy instead (Q28, #320). He writes a personal note
// on 4.c3, which saves, and which the coach never sees (R-21).
import { expect, type BrowserContext, type Page } from '@playwright/test';
import {
  ROKAS,
  coachReady,
  playerAccepts,
  type Cast,
} from './support/assignment-people';
import { assignTo, fixture, importRepertoire } from './support/assignments';
import { playOnBoard } from './support/board';
import { createInvite } from './support/coaching';
import { en, test } from './support/journey';
import { chip, chooseVariationAt } from './support/repertoires';

const ITALIAN = 'Itališkoji partija';
/** Rokas's eight Italian lines, the coach's comment on 4.c3 among them. */
const ITALIAN_PGN = fixture('italiskoji.pgn');
const C3_COMMENT = 'Ruošiame d4, bet neskubame.';

/** The page of `name` among the coach's repertoires. */
async function openOwn(coach: Page, name: string): Promise<void> {
  await coach.goto('/repertoires');
  await coach.getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(coach.getByRole('heading', { level: 1 })).toHaveText(name);
}

/** Rokas's personal note on 4.c3 of the assigned Italian (U1-M1-6). */
const ROKAS_NOTE = 'Mano: po c3 nepamiršti d4.';

/**
 * U1-M1-6, on the assigned Italian: no Edit, and a move it lacks is refused
 * with the way to his own copy (Q28); a personal note on 4.c3 saves and
 * stays.
 */
async function blockedThenNote(rokas: Page, cast: Cast): Promise<void> {
  const { messages } = cast;
  const r = messages.repertoires;
  await rokas.getByRole('link', { name: ITALIAN, exact: true }).click();
  await expect(rokas).toHaveURL(/\/repertoires\/assigned\/[0-9a-f-]{36}$/);
  await chooseVariationAt(rokas, 0);
  await expect(rokas.getByRole('switch', { name: r.mode.build })).toHaveCount(
    0,
  );
  await playOnBoard({ page: rokas, isMobile: false }, 'd2', 'd4');
  await expect(
    rokas.getByText(messages.assignment.notInVariation),
  ).toBeVisible();
  await expect(
    rokas.getByRole('link', { name: messages.assignment.fork.label }),
  ).toBeVisible();
  await chip(rokas, `4. c3, ${r.moves.hasComment}`).click();
  await rokas.getByRole('button', { name: r.note.label }).click();
  await rokas
    .getByRole('textbox', { name: r.note.label, exact: true })
    .fill(ROKAS_NOTE);
  await rokas.getByRole('button', { name: r.note.save }).click();
  await expect(rokas.getByText(r.note.saved)).toBeVisible();
  await rokas.reload();
  await chooseVariationAt(rokas, 0);
  await chip(rokas, `4. c3, ${r.moves.hasComment}, ${r.moves.hasNote}`).click();
  await expect(
    rokas.getByRole('textbox', { name: r.note.label, exact: true }),
  ).toHaveValue(ROKAS_NOTE);
}

/** U1-M1-6: neither the coach's Italian nor his page of Rokas holds the note. */
async function coachNeverSeesNote(coach: Page, cast: Cast): Promise<void> {
  await openOwn(coach, ITALIAN);
  await chooseVariationAt(coach, 0);
  await chip(
    coach,
    `4. c3, ${cast.messages.repertoires.moves.hasComment}`,
  ).click();
  await expect(coach.getByText(C3_COMMENT)).toBeVisible();
  expect(await coach.content()).not.toContain(ROKAS_NOTE);
  await coach.goto('/coach');
  await coach.getByRole('link', { name: ROKAS, exact: true }).click();
  await expect(coach).toHaveURL(/\/coach\/students\//);
  await expect(coach.getByText(ITALIAN).first()).toBeVisible();
  expect(await coach.content()).not.toContain(ROKAS_NOTE);
}

test(`U1-M1-6: on his coach's Italian Rokas cannot change a move and is offered his own copy; his note on 4.c3 saves and the coach never sees it`, async ({
  page: coach,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const devices: BrowserContext[] = [];
  const messages = en;
  const cast: Cast = { messages, browser, request, devices };
  try {
    await coachReady(coach, cast);
    const link = await createInvite(coach, messages);
    const rokas = await playerAccepts(cast, { link, name: ROKAS });
    await importRepertoire(coach, messages, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    await assignTo(coach, messages, { target: ROKAS });
    await rokas.reload();
    await blockedThenNote(rokas, cast);
    await coachNeverSeesNote(coach, cast);
  } finally {
    for (const device of devices) await device.close();
  }
});
