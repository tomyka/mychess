'use client';

import { VARIATIONS_PER_DAY } from '@mychess/chess';
import type { SettingsRepertoire } from '@mychess/db';
import type { TrainingSettings } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useActionState, useId, type JSX } from 'react';
import { TRAINING_SETTINGS_SECTION } from '../../lib/routes';
import { pillClass } from '../pill';
import { StatusLine } from '../status-line';
import { submitByHand } from '../submit-by-hand';
import {
  updateTrainingSettingsAction,
  type TrainingSettingsState,
} from './actions';
import { SaveRow } from './save-row';
import { repertoireField } from './training-fields';
import { SECTION_TITLE, SETTINGS_CARD } from './styles';

const INITIAL: TrainingSettingsState = {};

/** The limits' field names, as the form sends them and the refusals name them. */
type LimitName = 'sessionSize' | 'variationsPerDay';

/** A whole-number field with its label, its range, and a refusal mark. */
function LimitField({
  name,
  initial,
  min,
  max,
  invalid,
  statusId,
}: {
  readonly name: LimitName;
  readonly initial: number;
  readonly min: number;
  readonly max: number;
  readonly invalid: boolean;
  readonly statusId: string;
}): JSX.Element {
  const t = useTranslations('training.settings');
  const fieldId = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="font-semibold">
        {t(`${name}Label`)}
      </label>
      <input
        id={fieldId}
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        defaultValue={initial}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${hintId} ${statusId}` : hintId}
        className="min-h-touch w-32 rounded-control border border-border-strong bg-surface px-3 text-base text-fg aria-invalid:border-error"
      />
      <p id={hintId} className="text-sm text-fg-muted">
        {t(`${name}Hint`)}
      </p>
    </div>
  );
}

/**
 * R-205: whether the learn pass shows arrows on new moves. Unticked, the
 * browser sends nothing, which the server reads as off.
 */
function ArrowsField({ initial }: { readonly initial: boolean }): JSX.Element {
  const t = useTranslations('training.settings');
  const fieldId = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-touch items-center gap-3">
        <input
          id={fieldId}
          name="learnArrows"
          type="checkbox"
          defaultChecked={initial}
          aria-describedby={hintId}
          className="size-5 accent-accent"
        />
        <label htmlFor={fieldId} className="font-semibold">
          {t('learnArrowsLabel')}
        </label>
      </div>
      {/* Under the label's text: past the box and its gap (UX sign-off). */}
      <p id={hintId} className="pl-8 text-sm text-fg-muted">
        {t('learnArrowsHint')}
      </p>
    </div>
  );
}

/** The two limits (R-62, R-269), each with the domain's range. */
function LimitFields({
  settings,
  invalid,
  statusId,
}: {
  readonly settings: TrainingSettings;
  readonly invalid: (field: LimitName) => boolean;
  readonly statusId: string;
}): JSX.Element {
  return (
    <>
      <LimitField
        name="sessionSize"
        initial={settings.sessionSize}
        min={10}
        max={100}
        invalid={invalid('sessionSize')}
        statusId={statusId}
      />
      <LimitField
        name="variationsPerDay"
        initial={settings.variationsPerDay}
        min={VARIATIONS_PER_DAY.min}
        max={VARIATIONS_PER_DAY.max}
        invalid={invalid('variationsPerDay')}
        statusId={statusId}
      />
    </>
  );
}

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
              <span className={pillClass('neutral')}>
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
 * Each repertoire's own variations a day (R-238, R-269), in learn order, the
 * default as each field's placeholder; nothing without repertoires.
 */
function RepertoireLimits({
  repertoires,
  fallback,
  invalidId,
  statusId,
}: {
  readonly repertoires: readonly SettingsRepertoire[];
  readonly fallback: number;
  readonly invalidId: string | undefined;
  readonly statusId: string;
}): JSX.Element | null {
  const t = useTranslations('training.settings');
  const titleId = useId();
  const hintId = useId();
  if (repertoires.length === 0) return null;
  return (
    <fieldset
      aria-labelledby={titleId}
      aria-describedby={hintId}
      // min-w-0: a fieldset is min-content wide by default, which would
      // stop the names truncating and push the fields off a phone.
      className="flex min-w-0 flex-col gap-2"
    >
      <legend id={titleId} className="font-semibold">
        {t('perRepertoireTitle')}
      </legend>
      <p id={hintId} className="text-sm text-fg-muted">
        {t('perRepertoireHint')}
      </p>
      <ul className="flex flex-col gap-2">
        {repertoires.map((repertoire) => (
          <RepertoireLimitRow
            key={repertoire.id}
            repertoire={repertoire}
            fallback={fallback}
            invalid={repertoire.id === invalidId}
            statusId={statusId}
          />
        ))}
      </ul>
    </fieldset>
  );
}

/**
 * The player's training settings (R-62, R-205, R-238, R-269): reviews per
 * session, the default variations a day and each repertoire's own, and the
 * learn arrows. The server parses them with the domain's bounds; a refusal
 * marks its field and keeps what was typed.
 */
export function TrainingForm({
  settings,
  repertoires,
}: {
  readonly settings: TrainingSettings;
  /** Every repertoire the player trains, in learn order (R-145). */
  readonly repertoires: readonly SettingsRepertoire[];
}): JSX.Element {
  const t = useTranslations();
  const statusId = useId();
  const titleId = useId();
  const [state, action, pending] = useActionState(
    updateTrainingSettingsAction,
    INITIAL,
  );
  const refused = state.refusal !== undefined;
  const invalid = (field: LimitName) =>
    state.refusal === `training.settings.${field}`;
  return (
    <section
      id={TRAINING_SETTINGS_SECTION}
      aria-labelledby={titleId}
      className={SETTINGS_CARD}
    >
      <h2 id={titleId} className={SECTION_TITLE}>
        {t('training.settings.title')}
      </h2>
      <StatusLine
        id={statusId}
        text={state.refusal === undefined ? null : t(state.refusal)}
        tone="error"
      />
      {/* noValidate: the server's refusal is shown in the page's language,
          not the browser's. */}
      <form
        noValidate
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-6"
      >
        <LimitFields
          settings={settings}
          invalid={invalid}
          statusId={statusId}
        />
        <RepertoireLimits
          repertoires={repertoires}
          fallback={settings.variationsPerDay}
          invalidId={state.repertoireId}
          statusId={statusId}
        />
        <ArrowsField initial={settings.learnArrows} />
        <SaveRow
          label={t('training.settings.submit')}
          pending={pending}
          saved={!refused && state.saved === true}
        />
      </form>
    </section>
  );
}
