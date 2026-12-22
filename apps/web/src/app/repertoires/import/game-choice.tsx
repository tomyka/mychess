'use client';

import type { FileGame } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { Pill } from '../../pill';

const TAG_KEY = { test: 'gameTest', played: 'gamePlayed' } as const;

/** Why a game is left out by default (R-324): a test or a played game. */
function KindTag({
  kind,
}: {
  readonly kind: FileGame['kind'];
}): JSX.Element | null {
  const t = useTranslations('repertoires.import');
  if (kind === 'line') return null;
  return <Pill tone="neutral">{t(TAG_KEY[kind])}</Pill>;
}

/**
 * One game: its checkbox, its number in the file (as skipped games cite it),
 * its name, else the opening it reaches, else "Game N", and its tag. The
 * whole row is the 44px target.
 */
function GameRow({
  game,
  checked,
  onChange,
}: {
  readonly game: FileGame;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): JSX.Element {
  const t = useTranslations('repertoires.import');
  const title =
    game.name ?? game.opening ?? t('gameUnnamed', { game: game.game });
  return (
    <li>
      <label className="flex min-h-touch cursor-pointer items-center gap-3 px-3 py-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.currentTarget.checked);
          }}
          className="size-5 shrink-0 accent-accent"
        />
        <span className="w-7 shrink-0 text-right text-fg-muted tabular-nums">
          {game.game}
        </span>
        {/* Wrapped in full, like the variation list: no name is clamped. */}
        <span className="min-w-0 flex-1 break-words">{title}</span>
        <KindTag kind={game.kind} />
      </label>
    </li>
  );
}

/**
 * Select all or none. When it would change nothing it is unavailable, not
 * pending, so aria-disabled and a guarded click (buttons.ts), and no
 * preview is sent.
 */
function SelectButton({
  unavailable,
  onClick,
  children,
}: {
  readonly unavailable: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-disabled={unavailable ? true : undefined}
      onClick={() => {
        if (!unavailable) onClick();
      }}
      className={SECONDARY_BUTTON}
    >
      {children}
    </button>
  );
}

export interface GameChoiceProps {
  /** The file's valid games, in file order. */
  readonly games: readonly FileGame[];
  /** The numbers of the games selected. */
  readonly selected: readonly number[];
  /** The Player changed the selection to `selected`, in file order. */
  readonly onSelect: (selected: readonly number[]) => void;
}

/**
 * The file's games to choose from (R-324), each with a checkbox, tests and
 * played games tagged, with how many are selected and Select all / none.
 * A long list scrolls in its own box so the rest of the summary stays near.
 */
export function GameChoice({
  games,
  selected,
  onSelect,
}: GameChoiceProps): JSX.Element {
  const t = useTranslations('repertoires.import');
  const chosen = new Set(selected);
  const numbers = games.map((game) => game.game);
  const toggle = (game: number, on: boolean): void => {
    onSelect(numbers.filter((n) => (n === game ? on : chosen.has(n))));
  };
  const count = numbers.filter((n) => chosen.has(n)).length;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-base font-semibold">{t('gamesTitle')}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-fg-muted tabular-nums">
          {t('gamesSelected', { selected: count, count: games.length })}
        </p>
        <div className="flex gap-2">
          <SelectButton
            unavailable={count === games.length}
            onClick={() => {
              onSelect(numbers);
            }}
          >
            {t('gamesAll')}
          </SelectButton>
          <SelectButton
            unavailable={count === 0}
            onClick={() => {
              onSelect([]);
            }}
          >
            {t('gamesNone')}
          </SelectButton>
        </div>
      </div>
      <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-card border border-border">
        {games.map((game) => (
          <GameRow
            key={game.game}
            game={game}
            checked={chosen.has(game.game)}
            onChange={(on) => {
              toggle(game.game, on);
            }}
          />
        ))}
      </ul>
    </fieldset>
  );
}
