import { useFormatter } from 'next-intl';

/** A game's date (`YYYY-MM-DD`, a calendar day) as the page's language writes it. */
const DATE_FORMAT = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
} as const;

/** When a game was played, or the caller's words for an unknown date. */
export function useGameDate(
  playedOn: string | null,
  unknownText: string,
): string {
  const format = useFormatter();
  return playedOn === null
    ? unknownText
    : format.dateTime(new Date(`${playedOn}T00:00:00Z`), DATE_FORMAT);
}
