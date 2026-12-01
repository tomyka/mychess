'use client';

import { useTranslations } from 'next-intl';
import { useId, type JSX, type ReactNode } from 'react';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../buttons';
import { FileField, PasteField } from '../../pgn-source-fields';
import { SECTION, SECTION_TITLE } from '../../settings/styles';
import { SideField } from '../side-field';
import { StepNumber } from './step-number';
import type { ChosenView, FileStepView } from './use-import-flow';

export interface FileStepProps {
  readonly step: FileStepView;
  /** The step's status line. */
  readonly status: ReactNode;
}

/** Step 1: the file or pasted PGN, and the side it is a repertoire for. */
export function FileStep({ step, status }: FileStepProps): JSX.Element {
  const t = useTranslations('repertoires.import');
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={SECTION}>
      <h2 id={titleId} className={SECTION_TITLE}>
        <StepNumber n={1} />
        {t('fileTitle')}
      </h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          step.onSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <FileField
          namespace="repertoires.import"
          file={step.file}
          fileRef={step.fileRef}
          onFile={step.onFile}
        />
        <PasteField
          namespace="repertoires.import"
          pasted={step.pasted}
          onPaste={step.onPaste}
        />
        <SideField held={step.side} />
        <button
          type="submit"
          disabled={step.pending}
          className={`${PRIMARY_BUTTON} w-full sm:w-auto sm:self-start`}
        >
          {t('preview')}
        </button>
        {status}
      </form>
    </section>
  );
}

/**
 * Step 1 once previewed: the file (or "Pasted PGN") and side on one line,
 * with "Change".
 */
export function ChosenFile({ name, side, onChange }: ChosenView): JSX.Element {
  const t = useTranslations('repertoires');
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
      <p className="min-w-0 truncate font-medium">
        <StepNumber n={1} />
        {t('import.chosen', {
          name: name ?? t('import.pasted'),
          side: t(`create.${side}`),
        })}
      </p>
      <button type="button" onClick={onChange} className={SECONDARY_BUTTON}>
        {t('import.change')}
      </button>
    </div>
  );
}
