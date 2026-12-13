'use client';

import { SIDES, speedsAmong, type GameSpeed } from '@mychess/chess';
import { GAME_PLAYS } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type JSX, type ReactNode } from 'react';
import {
  GAMES_PARAMS,
  GAMES_SEARCH_MAX,
  gamesListPath,
  ROUTES,
  type GamesQuery,
} from '../../lib/routes';
import type { GameFamily } from '../../server/imported-games';
import { PRIMARY_BUTTON, QUIET_ACTION, SECONDARY_BUTTON } from '../buttons';
import { FIELD } from '../fields';
import { Sheet } from '../sheet';
import { activeFilters, submittedPath } from './games-query-form';

const OUTCOMES = ['win', 'draw', 'loss'] as const;

/**
 * A search or filter form: a GET to My games before the page's script
 * runs, a navigation to the same address after (#484).
 */
function QueryForm({
  query,
  label,
  onDone,
  className,
  children,
}: {
  readonly query: GamesQuery;
  readonly label: string;
  readonly onDone?: () => void;
  readonly className: string;
  readonly children: ReactNode;
}): JSX.Element {
  const router = useRouter();
  return (
    <form
      role={label === '' ? undefined : 'search'}
      aria-label={label === '' ? undefined : label}
      action={ROUTES.games}
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(submittedPath(query, new FormData(event.currentTarget)));
        onDone?.();
      }}
      className={className}
    >
      {children}
    </form>
  );
}

/** One labelled select of the filters; `apply` sends its form on a change. */
function Choice({
  name,
  label,
  value,
  apply,
  children,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly apply: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={value}
        onChange={(event) => {
          if (apply) event.currentTarget.form?.requestSubmit();
        }}
        className={`${FIELD} min-w-0`}
      >
        {children}
      </select>
    </div>
  );
}

/** A choice among `values`, each worded by the filters' messages, with All first. */
function ListChoice({
  name,
  label,
  value,
  values,
  apply,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string | null;
  readonly values: readonly (
    'white' | 'black' | 'win' | 'draw' | 'loss' | 'online' | 'otb'
  )[];
  readonly apply: boolean;
}): JSX.Element {
  const t = useTranslations('games.filters');
  return (
    <Choice name={name} label={label} value={value ?? ''} apply={apply}>
      <option value="">{t('all')}</option>
      {values.map((v) => (
        <option key={v} value={v}>
          {t(v)}
        </option>
      ))}
    </Choice>
  );
}

/**
 * The speed choice (R-313): All, then the speeds the player's games have,
 * and the one the address names though no game has it any more.
 */
function SpeedChoice({
  value,
  speeds,
  apply,
}: {
  readonly value: GameSpeed | null;
  readonly speeds: readonly GameSpeed[];
  readonly apply: boolean;
}): JSX.Element {
  const t = useTranslations('games');
  const shown = speedsAmong(value === null ? speeds : [...speeds, value]);
  return (
    <Choice
      name={GAMES_PARAMS.speed}
      label={t('filters.speed')}
      value={value ?? ''}
      apply={apply}
    >
      <option value="">{t('filters.all')}</option>
      {shown.map((speed) => (
        <option key={speed} value={speed}>
          {t(`speed.${speed}`)}
        </option>
      ))}
    </Choice>
  );
}

/** What the filters choose from: the player's opening families and speeds. */
export interface FilterOptions {
  readonly families: readonly GameFamily[];
  readonly speeds: readonly GameSpeed[];
}

/** The side, result, played (#486), speed (R-313) and opening choices, each with All first. */
function FilterChoices({
  query,
  families,
  speeds,
  apply,
}: FilterOptions & {
  readonly query: GamesQuery;
  readonly apply: boolean;
}): JSX.Element {
  const t = useTranslations('games.filters');
  return (
    <>
      <ListChoice
        name={GAMES_PARAMS.side}
        label={t('side')}
        value={query.side}
        values={SIDES}
        apply={apply}
      />
      <ListChoice
        name={GAMES_PARAMS.outcome}
        label={t('result')}
        value={query.outcome}
        values={OUTCOMES}
        apply={apply}
      />
      <ListChoice
        name={GAMES_PARAMS.played}
        label={t('played')}
        value={query.played}
        values={GAME_PLAYS}
        apply={apply}
      />
      <SpeedChoice value={query.speed} speeds={speeds} apply={apply} />
      <Choice
        name={GAMES_PARAMS.opening}
        label={t('opening')}
        value={query.opening ?? ''}
        apply={apply}
      >
        <option value="">{t('allOpenings')}</option>
        {families.map(({ family, games }) => (
          <option key={family} value={family}>
            {t('openingChoice', { family, count: games })}
          </option>
        ))}
      </Choice>
    </>
  );
}

/** The phone's Filters button (with how many are set) and its sheet. */
function FilterSheet({
  query,
  options,
}: {
  readonly query: GamesQuery;
  readonly options: FilterOptions;
}): JSX.Element {
  const t = useTranslations('games.filters');
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const active = activeFilters(query);
  const close = (): void => {
    setOpen(false);
  };
  return (
    <div className="self-start md:hidden">
      <button
        ref={opener}
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        className={SECONDARY_BUTTON}
      >
        {active === 0 ? t('button') : t('buttonActive', { count: active })}
      </button>
      <Sheet
        open={open}
        onClose={close}
        titleId={titleId}
        returnFocusRef={opener}
      >
        <QueryForm
          query={query}
          label=""
          onDone={close}
          className="flex flex-col gap-4"
        >
          <h2 id={titleId} className="font-display text-xl font-semibold">
            {t('title')}
          </h2>
          <FilterChoices query={query} {...options} apply={false} />
          <button type="submit" className={PRIMARY_BUTTON}>
            {t('apply')}
          </button>
          <button
            type="button"
            onClick={close}
            className={`${QUIET_ACTION} self-end`}
          >
            {t('close')}
          </button>
        </QueryForm>
      </Sheet>
    </div>
  );
}

/**
 * My games' controls (#484): the search box over the opponent and the
 * opening, then the filters: a Filters sheet on a phone, the five choices
 * inline from md, each applied as it changes. Every change goes back to the
 * first page and keeps the rest of the query.
 */
export function GamesControls({
  query,
  ...options
}: FilterOptions & { readonly query: GamesQuery }): JSX.Element {
  const t = useTranslations('games');
  // Keyed by the query, so the fields show it again after Clear filters or
  // Back: they are uncontrolled, to work before the script runs.
  return (
    <div key={gamesListPath(query)} className="flex flex-col gap-3">
      {/* The search on its own row, the five filters on a full-width row
          under it from md: side by side they ran past the page at 768px. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end md:max-w-xl">
        <QueryForm
          query={query}
          label={t('search.label')}
          className="flex min-w-0 flex-1 gap-2"
        >
          <input
            type="search"
            name={GAMES_PARAMS.q}
            defaultValue={query.q ?? ''}
            maxLength={GAMES_SEARCH_MAX}
            aria-label={t('search.label')}
            placeholder={t('search.label')}
            className={`${FIELD} min-w-0 flex-1`}
          />
          <button type="submit" className={SECONDARY_BUTTON}>
            {t('search.submit')}
          </button>
        </QueryForm>
        <FilterSheet query={query} options={options} />
      </div>
      <QueryForm
        query={query}
        label=""
        className="hidden gap-3 md:grid md:grid-cols-[auto_auto_auto_auto_minmax(12rem,1fr)]"
      >
        <FilterChoices query={query} {...options} apply />
      </QueryForm>
    </div>
  );
}
