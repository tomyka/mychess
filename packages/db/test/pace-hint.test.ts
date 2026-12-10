import { DEFAULT_TRAINING_SETTINGS } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { markPaceHint, paceWeek, saveTrainingSettings } from '../src';
import { reviewResults } from '../src/training-schema';
import { useTestDatabase } from '../src/testing';
import { seedPlayer } from './support/coaching';

const { db } = useTestDatabase();

/** Midday in Vilnius on 2026-12-10, so today began at 2026-12-09T22:00Z. */
const NOW = new Date('2026-12-10T10:00:00Z');
const HOUR = 3_600_000;
const REPERTOIRE = '3b241101-e2bb-4255-8caf-4136c566a962';

type Kind = 'pass' | 'lapse' | 'hint' | 'learned';

/** A result answered `daysAgo` days before NOW (at noon of that day). */
async function answered(
  playerId: string,
  daysAgo: number,
  kind: Kind = 'pass',
  applied = true,
): Promise<void> {
  const at = new Date(NOW.getTime() - daysAgo * 24 * HOUR);
  await db.insert(reviewResults).values({
    resultId: crypto.randomUUID(),
    playerId,
    moveKey: 'k',
    repertoireId: REPERTOIRE,
    kind,
    answeredAt: at,
    applied,
    receivedAt: at,
  });
}

describe('paceWeek (R-307)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
  });

  it('is seven empty days for a player who answered nothing', async () => {
    const week = await paceWeek(db, 'p', NOW);
    expect(week.days).toEqual(
      Array.from({ length: 7 }, () => ({ answers: 0, passes: 0 })),
    );
    expect(week.hintAt).toBeNull();
  });

  it('counts the answers of each day before today, oldest first, right ones apart', async () => {
    await answered('p', 7);
    await answered('p', 7, 'lapse');
    await answered('p', 1);
    await answered('p', 1);
    await answered('p', 1, 'hint');
    const { days } = await paceWeek(db, 'p', NOW);
    expect(days[0]).toEqual({ answers: 2, passes: 1 });
    expect(days[6]).toEqual({ answers: 3, passes: 2 });
    expect(days.slice(1, 6).every((d) => d.answers === 0)).toBe(true);
  });

  it('leaves out today, older days, learning and results that were not applied', async () => {
    await answered('p', 0);
    await answered('p', 8);
    await answered('p', 3, 'learned');
    await answered('p', 3, 'pass', false);
    const { days } = await paceWeek(db, 'p', NOW);
    expect(days.every((d) => d.answers === 0)).toBe(true);
  });

  it("reads only the player's own answers", async () => {
    // Days run oldest first, so yesterday is index 6 and two days ago is 5.
    await answered('q', 2);
    expect((await paceWeek(db, 'p', NOW)).days[5]).toEqual({
      answers: 0,
      passes: 0,
    });
    expect((await paceWeek(db, 'q', NOW)).days[5]).toEqual({
      answers: 1,
      passes: 1,
    });
  });
});

describe('markPaceHint and the numbers (R-307)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
  });

  it('notes when a suggestion was dealt with', async () => {
    await markPaceHint(db, 'p', NOW);
    expect((await paceWeek(db, 'p', NOW)).hintAt).toEqual(NOW);
  });

  it('is started anew by a change of the numbers, not by a save that changes none', async () => {
    const same = {
      ...DEFAULT_TRAINING_SETTINGS,
      ownVariationsPerDay: new Map<string, number | null>(),
    };
    await saveTrainingSettings(db, 'p', same, NOW);
    expect((await paceWeek(db, 'p', NOW)).hintAt).toBeNull();
    await saveTrainingSettings(db, 'p', { ...same, learnArrows: false }, NOW);
    expect((await paceWeek(db, 'p', NOW)).hintAt).toBeNull();
    await saveTrainingSettings(db, 'p', { ...same, reviewBudget: 40 }, NOW);
    expect((await paceWeek(db, 'p', NOW)).hintAt).toEqual(NOW);
  });
});
