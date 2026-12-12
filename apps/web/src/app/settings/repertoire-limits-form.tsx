'use client';

import { VARIATIONS_PER_DAY } from '@mychess/chess';
import type { SettingsRepertoire } from '@mychess/db';
import { useTranslations } from 'next-intl';
import { useActionState, useId, type JSX } from 'react';
import { pillClass } from '../pill';
import { StatusLine } from '../status-line';
import { submitByHand } from '../submit-by-hand';
import {
  updateRepertoireLimitsAction,
  type TrainingSettingsState,
} from './actions';
import { SaveRow } from './save-row';
import { repertoireField } from './training-fields';

const INITIAL: TrainingSettingsState = {};

/** One repertoire's own variations a day: its name and side, then its field. */
function RepertoireLimitRow({
  repertoire,
  fallback,
  invalid,
  statusId,
}: {
  readonly repertoire: SettingsRepertoire;
  readonly fallback: number;
  readonly invalid: boolean;
  readonly statusId: string;
}): JSX.Element {
  const t = useTranslations();
  const fieldId = useId();
  return (
    <li className="flex min-h-touch items-center gap-3">
      {/* The name truncates on its own line; on a phone the side and the
          Paused pill go under it, so the name keeps the row's width (UX
          sign-off). The separator stays in the field's name. */}
      <label
        htmlFor={fieldId}
        className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center"
      >
        <span className="min-w-0 truncate">{repertoire.name}</span>
        <span className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap text-fg-muted sm:text-base">
          <span className="whitespace-pre">
            <span className="max-sm:sr-only">
              {t('repertoires.list.separator')}
            </span>
            {t(
              repertoire.side === 'white'
                ? 'repertoires.list.white'
                : 'repertoires.list.black',
            )}
          </span>
          {repertoire.paused ? (
            <>
              {/* Keeps "White Paused" apart in the field's name. */}{' '}
              <span className={pillClass('neutral')} data-tone="neutral">
                {t('assignment.badge.paused')}
              </span>
            </>
          ) : null}
        </span>
      </label>
      <input
        id={fieldId}
        name={repertoireField(repertoire.id)}
        type="number"
        inputMode="numeric"
        min={VARIATIONS_PER_DAY.min}
        max={VARIATIONS_PER_DAY.max}
        step={1}
        placeholder={String(fallback)}
        defaultValue={repertoire.variationsPerDay ?? ''}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? statusId : undefined}
        className="min-h-touch w-32 shrink-0 rounded-control border border-border-strong bg-surface px-3 text-base text-fg aria-invalid:border-error"
      />
    </li>
  );
}

/**
 * Settings' Per repertoire screen (R-238, R-269, #485): each repertoire the
 * player trains, in learn order, with its own variations a day, the default
 * as each field's placeholder, and one Save. Saving keeps the other
 * training settings as stored; a refusal marks its repertoire's field.
 */
export function RepertoireLimitsForm({
  repertoires,
  fallback,
}: {
  /** Every repertoire the player trains, in learn order (R-145). */
  readonly repertoires: readonly SettingsRepertoire[];
  /** The default variations a day, each field's placeholder. */
  readonly fallback: number;
}): JSX.Element {
  const t = useTranslations();
  const statusId = useId();
  const hintId = useId();
  const [state, action, pending] = useActionState(
    updateRepertoireLimitsAction,
    INITIAL,
  );
  if (repertoires.length === 0) {
    return (
      <p className="text-fg-muted">
        {t('settings.training.perRepertoireEmpty')}
      </p>
    );
  }
  return (
    <>
      <StatusLine
        id={statusId}
        text={state.refusal === undefined ? null : t(state.refusal)}
        tone="error"
      />
      {/* noValidate: the server's refusal is shown in the page's language,
          not the browser's. */}
      <form
        noValidate
        aria-describedby={hintId}
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-6"
      >
        <p id={hintId} className="text-sm text-fg-muted">
          {t('training.settings.perRepertoireHint')}
        </p>
        <ul className="flex flex-col gap-2">
          {repertoires.map((repertoire) => (
            <RepertoireLimitRow
              key={repertoire.id}
              repertoire={repertoire}
              fallback={fallback}
              invalid={repertoire.id === state.repertoireId}
              statusId={statusId}
            />
          ))}
        </ul>
        <SaveRow
          label={t('training.settings.submit')}
          pending={pending}
          saved={state.refusal === undefined && state.saved === true}
        />
      </form>
    </>
  );
}
