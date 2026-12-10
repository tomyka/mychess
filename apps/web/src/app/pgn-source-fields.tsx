'use client';

import { useTranslations } from 'next-intl';
import { useId, type DragEvent, type JSX, type RefObject } from 'react';
import { SECONDARY_BUTTON } from './buttons';

/**
 * The catalogue group a source field takes its texts from: it holds `file`,
 * `fileHint`, `fileChosen` and `paste`.
 */
export type SourceNamespace = 'repertoires.import' | 'games.import';

const ACCEPT = '.pgn,application/x-chess-pgn,text/plain';

/** The file chooser: a real file input behind a dashed drop zone. */
export function FileField({
  namespace,
  file,
  fileRef,
  onFile,
  autoFocus = false,
}: {
  readonly namespace: SourceNamespace;
  readonly file: File | null;
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly onFile: (file: File | null) => void;
  /** Focus the file input on arriving (Add games' Upload a PGN file, #484). */
  readonly autoFocus?: boolean;
}): JSX.Element {
  const t = useTranslations(namespace);
  const id = useId();
  const drop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    onFile(event.dataTransfer.files[0] ?? null);
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDrop={drop}
        className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-card border-2 border-dashed border-border-strong p-4 has-focus-visible:ring-2 has-focus-visible:ring-accent"
      >
        <input
          ref={fileRef}
          id={id}
          type="file"
          accept={ACCEPT}
          autoFocus={autoFocus}
          onChange={(event) => {
            onFile(event.currentTarget.files?.[0] ?? null);
          }}
          className="sr-only"
        />
        <label htmlFor={id} className={`${SECONDARY_BUTTON} cursor-pointer`}>
          {t('file')}
        </label>
        <p className="hidden text-sm text-fg-muted sm:block">{t('fileHint')}</p>
      </div>
      {file === null ? null : (
        <p className="text-sm">
          {t('fileChosen', {
            name: file.name,
            size: Math.ceil(file.size / 1024),
          })}
        </p>
      )}
    </div>
  );
}

/** The PGN pasted instead of a file (R-209); typing in it drops the file. */
export function PasteField({
  namespace,
  pasted,
  onPaste,
  autoFocus = false,
}: {
  readonly namespace: SourceNamespace;
  readonly pasted: string;
  readonly onPaste: (text: string) => void;
  /** Focus the text on arriving (Add games' Paste PGN, #484). */
  readonly autoFocus?: boolean;
}): JSX.Element {
  const t = useTranslations(namespace);
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {t('paste')}
      </label>
      {/* text-base on the phone: a smaller font makes iOS zoom in on focus. */}
      <textarea
        id={id}
        value={pasted}
        autoFocus={autoFocus}
        rows={6}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(event) => {
          onPaste(event.currentTarget.value);
        }}
        className="min-h-32 w-full rounded-control border border-border-strong bg-surface px-3 py-2 font-mono text-base text-fg sm:text-sm"
      />
    </div>
  );
}
