import { useFormatter, useTranslations } from 'next-intl';

/** A game's date (`YYYY-MM-DD`, a calendar day) as the page's language writes it. */
const DATE_FORMAT = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
} as const;

/** When a game was played, or that the date is unknown. */
export function useGameDate(playedOn: string | null): string {
  const t = useTranslations('games');
  const format = useFormatter();
  return playedOn === null
    ? t('row.unknownDate')
    : format.dateTime(new Date(`${playedOn}T00:00:00Z`), DATE_FORMAT);
}
