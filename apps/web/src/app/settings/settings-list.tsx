'use client';

import type { AccountRef, Provider } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useActionState, useId, type JSX } from 'react';
import { useFormStatus } from 'react-dom';
import {
  coachPlayerPath,
  ROUTES,
  SETTINGS_SCREENS,
  settingsPagePath,
  tabIdOf,
  type SettingsScreen,
} from '../../lib/routes';
import type { SettingsOverview } from '../../server/settings-overview';
import { FORWARD_ICON, Icon } from '../line-icon';
import { StatusLine } from '../status-line';
import { useInstall } from '../use-install';
import {
  startCoachingAction,
  stopCoachingAction,
  type StopCoachingState,
} from './coaching-actions';
import { TEXT_LINK } from './styles';

const GROUP =
  'flex flex-col divide-y divide-border overflow-hidden rounded-card border border-card-edge bg-surface shadow-card';
const ROW = 'flex min-h-touch items-center gap-3 px-4 py-3';
const LINK_ROW = `${ROW} hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent aria-[current=page]:bg-accent-soft`;

/** A screen's path, keeping the tab Settings was opened from. */
function useScreenHref(screen: SettingsScreen): string {
  const from = tabIdOf(useSearchParams().get('from'));
  return settingsPagePath(screen, from);
}

/**
 * Whether `screen` is the one open beside the list. `/settings` shows
 * Training beside it from lg (#485): marked there, but not named current,
 * as on a phone the list is that page alone.
 */
function useOpenState(screen: SettingsScreen): 'current' | 'beside' | null {
  const path = usePathname();
  if (path === screen) return 'current';
  return path === ROUTES.settings && screen === SETTINGS_SCREENS.training
    ? 'beside'
    : null;
}

/** One row opening a screen: its name, its current value, and a chevron. */
function ScreenRow({
  screen,
  label,
  value,
  danger = false,
}: {
  readonly screen: SettingsScreen;
  readonly label: string;
  readonly value?: string;
  readonly danger?: boolean;
}): JSX.Element {
  const href = useScreenHref(screen);
  const open = useOpenState(screen);
  return (
    <li>
      <Link
        href={href}
        aria-current={open === 'current' ? 'page' : undefined}
        className={`${LINK_ROW} ${open === 'beside' ? 'lg:bg-accent-soft' : ''}`}
        data-state={open ?? undefined}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={danger ? 'font-semibold text-error' : 'font-semibold'}
            data-tone={danger ? 'error' : undefined}
          >
            {label}
          </span>
          {value === undefined ? null : (
            <span className="truncate text-sm text-fg-muted">{value}</span>
          )}
        </span>
        <Icon path={FORWARD_ICON} className="size-5 shrink-0 text-fg-muted" />
      </Link>
    </li>
  );
}

/** The players a coach must unlink before Coach mode can go off (R-100). */
function UnlinkFirst({
  players,
}: {
  readonly players: readonly AccountRef[];
}): JSX.Element {
  const t = useTranslations('settings.coachMode');
  return (
    <div className="flex flex-col gap-2 px-4 pb-3">
      <p>{t('unlinkFirst')}</p>
      <ul className="flex flex-col">
        {players.map((player) => (
          <li key={player.id}>
            <Link href={coachPlayerPath(player.id)} className={TEXT_LINK}>
              {player.displayName}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const INITIAL: StopCoachingState = {};

/**
 * Coach mode as a switch in its row (R-11, R-13, #485): it acts at once.
 * Anyone may switch it on; switching it off is refused while players are
 * linked (R-100), and the players to unlink show under the row.
 */
function CoachModeRow({ isCoach }: { readonly isCoach: boolean }): JSX.Element {
  const t = useTranslations();
  const hintId = useId();
  const [state, stop] = useActionState(stopCoachingAction, INITIAL);
  return (
    <li>
      <form
        action={isCoach ? stop : startCoachingAction}
        className={`${ROW} justify-between`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{t('settings.list.coachMode')}</span>
          <span id={hintId} className="text-sm text-fg-muted">
            {isCoach
              ? t('settings.coachMode.offNote')
              : t('settings.coachMode.intro')}
          </span>
        </span>
        <CoachSwitch on={isCoach} hintId={hintId} />
      </form>
      <StatusLine
        text={state.refusal === undefined ? null : t(state.refusal)}
        tone="error"
      />
      {state.players === undefined || state.players.length === 0 ? null : (
        <UnlinkFirst players={state.players} />
      )}
    </li>
  );
}

/** The switch itself: a submit button whose state is `aria-checked`, off while it acts. */
function CoachSwitch({
  on,
  hintId,
}: {
  readonly on: boolean;
  readonly hintId: string;
}): JSX.Element {
  const t = useTranslations('settings.list');
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      role="switch"
      aria-checked={on}
      aria-label={t('coachMode')}
      aria-describedby={hintId}
      className="group flex min-h-touch min-w-touch shrink-0 items-center justify-center disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className="relative h-6 w-11 rounded-full bg-border-strong transition-colors group-aria-checked:bg-accent"
      >
        <span className="absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-card transition-transform group-aria-checked:translate-x-5" />
      </span>
    </button>
  );
}

/** Install the app, where the browser offers one (R-7, #438). */
function InstallRow(): JSX.Element | null {
  const t = useTranslations('settings.list');
  const { mode } = useInstall();
  if (mode === 'none') return null;
  return <ScreenRow screen={SETTINGS_SCREENS.install} label={t('install')} />;
}

/** How the account signs in: email always, then each linked provider. */
function useSignInValue(providers: readonly Provider[]): string {
  const t = useTranslations('settings');
  return [
    t('list.email'),
    ...providers.map((provider) => t(`providers.${provider}`)),
  ].join(', ');
}

/** The training row's value: the pace (or Custom) and the reviews a day. */
function useTrainingValue(overview: SettingsOverview): string {
  const t = useTranslations('training.settings.pace');
  const pace =
    overview.pace === 'custom' ? t('custom') : t(`${overview.pace}.name`);
  return useTranslations('settings.list')('trainingValue', {
    pace,
    count: overview.reviewBudget,
  });
}

/**
 * Settings' list (#485): a row per screen with its current value, Coach
 * mode as a switch, then Install, Export and Delete account last. The whole
 * page on a phone; from lg the left pane beside the open screen.
 */
export function SettingsList({
  overview,
}: {
  readonly overview: SettingsOverview;
}): JSX.Element {
  const t = useTranslations('settings');
  const trainingValue = useTrainingValue(overview);
  const signInValue = useSignInValue(overview.providers);
  return (
    <nav aria-label={t('title')} className="flex flex-col gap-4">
      <ul className={GROUP}>
        <ScreenRow
          screen={SETTINGS_SCREENS.training}
          label={t('list.training')}
          value={trainingValue}
        />
        <ScreenRow
          screen={SETTINGS_SCREENS.profile}
          label={t('list.profile')}
          value={overview.displayName}
        />
        <ScreenRow
          screen={SETTINGS_SCREENS.signIn}
          label={t('list.signIn')}
          value={signInValue}
        />
        <ScreenRow
          screen={SETTINGS_SCREENS.chesscom}
          label={t('list.chesscom')}
          value={overview.chesscom ?? t('chesscom.notLinked')}
        />
        <ScreenRow
          screen={SETTINGS_SCREENS.coaches}
          label={t('list.coaches')}
          value={t('list.coachesValue', { count: overview.coaches })}
        />
        <CoachModeRow isCoach={overview.isCoach} />
      </ul>
      <ul className={GROUP}>
        <InstallRow />
        <ScreenRow screen={SETTINGS_SCREENS.export} label={t('list.export')} />
        <ScreenRow
          screen={SETTINGS_SCREENS.delete}
          label={t('list.delete')}
          danger
        />
      </ul>
    </nav>
  );
}
