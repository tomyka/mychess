'use client';

import type { SideChoice } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import type { AddGamesFrom } from '../../../lib/routes';
import { PRIMARY_BUTTON } from '../../buttons';
import { RADIO_CARD } from '../../fields';
import { FileField, PasteField } from '../../pgn-source-fields';
import { SECTION } from '../../settings/styles';
import { StatusLine } from '../../status-line';
import { ImportSummary } from './import-summary';
import { useAddGames, type Notice } from './use-add-games';

const CHOICES = [
  'auto',
  'white',
  'black',
] as const satisfies readonly SideChoice[];

const CHOICE = `${RADIO_CARD} flex min-h-touch cursor-pointer items-center gap-3 px-3`;

/** Which side the player was: Auto matches their names, or White or Black. */
function SideChoiceField({
  side,
  onSide,
}: {
  readonly side: SideChoice;
  readonly onSide: (side: SideChoice) => void;
}): JSX.Element {
  const t = useTranslations('games.import');
  const hintId = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">{t('sideTitle')}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {CHOICES.map((value) => (
          <label key={value} className={CHOICE}>
            <input
              type="radio"
              name="side"
              value={value}
              checked={value === side}
              aria-describedby={value === 'auto' ? hintId : undefined}
              onChange={() => {
                onSide(value);
              }}
              className="size-5 accent-accent"
            />
            {t(value)}
          </label>
        ))}
      </div>
      <p id={hintId} className="text-sm text-fg-muted">
        {t('autoHint')}
      </p>
    </fieldset>
  );
}

/** The refusal to show above the form, as one polite live region. */
function Refusal({ notice }: { readonly notice: Notice | null }): JSX.Element {
  const t = useTranslations();
  const text =
    notice === null
      ? null
      : t(
          notice.key,
          notice.limit === undefined ? {} : { limit: notice.limit },
        );
  return <StatusLine text={text} tone="error" />;
}

/**
 * Add games (#434): a PGN file or pasted text, the side the player was, one
 * button. What the upload came to shows below, and the form stays ready for
 * more. `focus` is the field the Add games sheet came for (#484).
 */
export function ImportForm({
  focus = null,
}: {
  readonly focus?: AddGamesFrom | null;
}): JSX.Element {
  const t = useTranslations('games.import');
  const form = useAddGames();
  return (
    <div className="flex flex-col gap-6">
      <section className={SECTION}>
        <Refusal notice={form.notice} />
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            form.onSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <FileField
            namespace="games.import"
            file={form.file}
            fileRef={form.fileRef}
            onFile={form.onFile}
            autoFocus={focus === 'file'}
          />
          <PasteField
            namespace="games.import"
            pasted={form.pasted}
            onPaste={form.onPaste}
            autoFocus={focus === 'paste'}
          />
          <SideChoiceField side={form.side} onSide={form.onSide} />
          <button
            type="submit"
            disabled={form.pending}
            className={`${PRIMARY_BUTTON} w-full sm:w-auto sm:self-start`}
          >
            {form.pending ? t('adding') : t('submit')}
          </button>
        </form>
      </section>
      {form.summary === null ? null : (
        <ImportSummary summary={form.summary} onMore={form.onMore} />
      )}
    </div>
  );
}
