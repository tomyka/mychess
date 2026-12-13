'use client';

import { GAME_SPEEDS, speedsAmong, type GameSpeed } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useId, useState, type JSX } from 'react';
import type { SearchSnapshot } from '../../server/fide-search';
import { FIELD } from '../fields';
import { GameList } from './game-list';

type FoundGame = SearchSnapshot['games'][number];

/** The speed a select's value names; null for All or any other value. */
const speedOf = (value: string): GameSpeed | null =>
  GAME_SPEEDS.find((speed) => speed === value) ?? null;

/**
 * A search's games under the speed filter (R-313): All, then each speed
 * of the games found. The filter works on the games already on the page;
 * like the searched ID, it is kept out of the address.
 */
export function FoundGames({
  games,
}: {
  readonly games: readonly FoundGame[];
}): JSX.Element {
  const [speed, setSpeed] = useState<GameSpeed | null>(null);
  const shown =
    speed === null ? games : games.filter((game) => game.speed === speed);
  return (
    <div className="flex flex-col gap-4">
      <SpeedFilter
        speeds={speedsAmong(games.map((game) => game.speed))}
        value={speed}
        onChange={setSpeed}
      />
      <GameList games={shown} />
    </div>
  );
}

/** The labelled speed select, with My games' wording. */
function SpeedFilter({
  speeds,
  value,
  onChange,
}: {
  readonly speeds: readonly GameSpeed[];
  readonly value: GameSpeed | null;
  readonly onChange: (speed: GameSpeed | null) => void;
}): JSX.Element {
  const t = useTranslations('games');
  const id = useId();
  return (
    <div className="flex flex-col gap-1 sm:max-w-xs">
      <label htmlFor={id} className="text-sm font-medium">
        {t('filters.speed')}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => {
          onChange(speedOf(event.currentTarget.value));
        }}
        className={FIELD}
      >
        <option value="">{t('filters.all')}</option>
        {speeds.map((s) => (
          <option key={s} value={s}>
            {t(`speed.${s}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
