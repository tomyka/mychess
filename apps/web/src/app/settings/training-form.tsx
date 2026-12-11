'use client';

import type { SettingsRepertoire } from '@mychess/db';
import type { TrainingSettings } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useActionState, useId, type JSX } from 'react';
import {
  SETTINGS_SCREENS,
  settingsPagePath,
  type TabId,
} from '../../lib/routes';
import { FORWARD_ICON, Icon } from '../line-icon';
import { StatusLine } from '../status-line';
import { submitByHand } from '../submit-by-hand';
import {
  updateTrainingSettingsAction,
  type TrainingSettingsState,
} from './actions';
import { PaceFields, type LimitName } from './pace-picker';
import { SaveRow } from './save-row';

const INITIAL: TrainingSettingsState = {};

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

/**
 * The way to the Per repertoire screen (#485), with how many repertoires
 * have their own number; nothing without repertoires.
 */
function PerRepertoireRow({
  repertoires,
  from,
}: {
  readonly repertoires: readonly SettingsRepertoire[];
  readonly from: TabId | null;
}): JSX.Element | null {
  const t = useTranslations();
  if (repertoires.length === 0) return null;
  const own = repertoires.filter((r) => r.variationsPerDay !== null).length;
  return (
    // The rule above is the wrapper's: on the rounded link it would curve.
    <div className="border-t border-border pt-2">
      <Link
        href={settingsPagePath(SETTINGS_SCREENS.repertoireLimits, from)}
        className="-mx-2 flex min-h-touch items-center gap-3 rounded-control px-2 py-2 hover:bg-sunken"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">
            {t('training.settings.perRepertoireTitle')}
          </span>
          <span className="text-sm text-fg-muted">
            {t('settings.training.perRepertoireValue', { count: own })}
          </span>
        </span>
        <Icon path={FORWARD_ICON} className="size-5 shrink-0 text-fg-muted" />
      </Link>
    </div>
  );
}

/**
 * Settings' Training screen (R-300 to R-303, R-205, #485): the pace, then
 * the Fine-tune fold with the daily review budget, the break, the learning
 * hold, the default variations a day and the learn arrows, and one Save;
 * then the way to Per repertoire. The server parses them with the domain's
 * bounds; a refusal marks its field, opens the fold and keeps what was
 * typed.
 */
export function TrainingForm({
  settings,
  repertoires,
  from,
}: {
  readonly settings: TrainingSettings;
  /** Every repertoire the player trains, in learn order (R-145). */
  readonly repertoires: readonly SettingsRepertoire[];
  readonly from: TabId | null;
}): JSX.Element {
  const t = useTranslations();
  const statusId = useId();
  const [state, action, pending] = useActionState(
    updateTrainingSettingsAction,
    INITIAL,
  );
  const refused = state.refusal !== undefined;
  const invalid = (field: LimitName) =>
    state.refusal === `training.settings.${field}`;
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
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-6"
      >
        <PaceFields settings={settings} invalid={invalid} statusId={statusId}>
          <ArrowsField initial={settings.learnArrows} />
        </PaceFields>
        <SaveRow
          label={t('training.settings.submit')}
          pending={pending}
          saved={!refused && state.saved === true}
        />
      </form>
      <PerRepertoireRow repertoires={repertoires} from={from} />
    </>
  );
}
