'use client';

import type { Variation, Standing } from '@mychess/chess';
import { useMessages, useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type JSX,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { isMessageKey } from '../../i18n/message-key';
import Link from 'next/link';
import { COMPACT_TONAL, DANGER_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { FIELD } from '../fields';
import { FORWARD_ICON, Icon } from '../line-icon';
import { StandingLine } from '../standing-line';
import { StatusLine } from '../status-line';
import type { FieldOutcome } from './field-save';

/** What the variation list can change in builder mode. */
export interface VariationBuilder {
  /** Saving, or the repertoire changed elsewhere. */
  readonly disabled: boolean;
  readonly onAdd: () => void;
  readonly onRename: (
    variationId: string,
    name: string,
  ) => Promise<FieldOutcome>;
  readonly onDelete: (variationId: string) => void;
}

export interface VariationRowProps {
  readonly variation: Variation;
  /** The variation on the board (the last one opened, else the first). */
  readonly current: boolean;
  /** What the row shows: told apart from a variation of the same name (R-158). */
  readonly title: string;
  /** Its own name without that distinction, which renaming starts from. */
  readonly name: string;
  readonly onChoose: (variationId: string) => void;
  readonly builder: VariationBuilder | undefined;
  /** The variation's standing, for a player who trains it (R-225). */
  readonly standing?: Standing | undefined;
  /**
   * Under the standing: "In progress" on the variation in progress, or the
   * variation to finish first on a refused one (R-270); null or absent:
   * nothing.
   */
  readonly learnNote?: string | null | undefined;
  /** Practice over the variation (R-320) while it has tracked moves; null or absent: none. */
  readonly practiceHref?: string | null | undefined;
  /** A self-test of the variation (R-321) while it has own moves; null or absent: none. */
  readonly selfTestHref?: string | null | undefined;
}

/** A row that looks tappable: a tint on hover and press (UX sign-off). */
const ROW =
  'flex min-h-touch w-full items-center gap-3 rounded-control px-3 py-2 text-left hover:bg-sunken active:bg-sunken aria-current:font-semibold';

type Step = 'idle' | 'renaming' | 'deleting';
/** Where focus returns when a rename or confirmation closes. */
type Back = 'rename' | 'delete';

/** Escape on a form element cancels it. */
const escapeCancels =
  (onCancel: () => void) =>
  (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') onCancel();
  };

/** The rename form's outcome text: the refusal's words, or a failure. */
function useRefusalText(refusal: string | null): string | null {
  const t = useTranslations();
  const messages = useMessages();
  if (refusal === null) return null;
  return isMessageKey(messages, refusal) ? t(refusal) : t('repertoires.failed');
}

/** Sends a rename; closes on success, keeps the refusal otherwise. */
function useRename(
  send: (name: string) => Promise<FieldOutcome>,
  onDone: () => void,
) {
  const [refusal, setRefusal] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submit = (name: string): void => {
    startTransition(async () => {
      try {
        const outcome = await send(name);
        if (outcome.ok) onDone();
        else setRefusal(outcome.refusal);
      } catch {
        setRefusal('repertoires.failed');
      }
    });
  };
  return { refusal, pending, submit };
}

/** The row as a name field with Save and Cancel; Escape cancels. */
function RenameForm({
  variationId,
  name: initial,
  builder,
  onDone,
}: {
  readonly variationId: string;
  /** The variation's own name, without any distinction (R-158). */
  readonly name: string;
  readonly builder: VariationBuilder;
  readonly onDone: () => void;
}): JSX.Element {
  const t = useTranslations('repertoires.variations');
  const fieldId = useId();
  const statusId = useId();
  const [name, setName] = useState(initial);
  const { refusal, pending, submit } = useRename(
    (typed) => builder.onRename(variationId, typed),
    onDone,
  );
  const said = useRefusalText(refusal);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(name);
      }}
      onKeyDown={escapeCancels(onDone)}
      className="flex flex-col gap-2 px-3 py-2"
    >
      <label htmlFor={fieldId} className="sr-only">
        {t('renameLabel')}
      </label>
      <input
        id={fieldId}
        value={name}
        autoFocus
        onChange={(event) => {
          setName(event.target.value);
        }}
        aria-invalid={refusal === null ? undefined : true}
        aria-describedby={refusal === null ? undefined : statusId}
        className={FIELD}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || builder.disabled}
          className={SECONDARY_BUTTON}
        >
          {t('renameSubmit')}
        </button>
        <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
          {t('renameCancel')}
        </button>
      </div>
      <StatusLine id={statusId} text={said} tone="error" />
    </form>
  );
}

/** "Delete variation {title}? ..." with Delete variation and Cancel (focused). */
function DeleteConfirm({
  title,
  onDelete,
  onCancel,
}: {
  readonly title: string;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const t = useTranslations('repertoires.variations');
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);
  return (
    <div
      onKeyDown={escapeCancels(onCancel)}
      className="flex flex-col gap-2 px-3 py-2"
    >
      <p>{t('deleteQuestion', { title })}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onDelete} className={DANGER_BUTTON}>
          {t('deleteConfirm')}
        </button>
        <button
          ref={cancel}
          type="button"
          onClick={onCancel}
          className={SECONDARY_BUTTON}
        >
          {t('deleteCancel')}
        </button>
      </div>
    </div>
  );
}

/** Focuses the button a closed rename or confirmation came from. */
function useReturnFocus(
  back: Back | null,
  refs: Readonly<Record<Back, RefObject<HTMLButtonElement | null>>>,
): void {
  useEffect(() => {
    if (back !== null) refs[back].current?.focus();
  }, [back, refs]);
}

/** The row's step, and closing a step with focus back on its button. */
function useRowSteps() {
  const [step, setStep] = useState<Step>('idle');
  const [back, setBack] = useState<{ readonly to: Back } | null>(null);
  const rename = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const [refs] = useState({ rename, delete: remove });
  useReturnFocus(back?.to ?? null, refs);
  const closeTo = (to: Back) => () => {
    setStep('idle');
    setBack({ to });
  };
  return { step, setStep, refs, closeTo };
}

/**
 * The variation's Rename variation and Delete variation, labelled, under its
 * title (spec, Builder), so titles do not squeeze beside icons.
 */
function RowEdits({
  title,
  disabled,
  refs,
  onStep,
}: {
  /** The row's title, which names the group: every row has the same two buttons. */
  readonly title: string;
  readonly disabled: boolean;
  readonly refs: Readonly<Record<Back, RefObject<HTMLButtonElement | null>>>;
  readonly onStep: (step: Step) => void;
}): JSX.Element {
  const t = useTranslations('repertoires.variations');
  return (
    <div
      role="group"
      aria-label={title}
      className="flex flex-wrap gap-2 px-3 pb-2"
    >
      <button
        ref={refs.rename}
        type="button"
        disabled={disabled}
        onClick={() => {
          onStep('renaming');
        }}
        className={SECONDARY_BUTTON}
      >
        {t('renameShort')}
      </button>
      <button
        ref={refs.delete}
        type="button"
        disabled={disabled}
        onClick={() => {
          onStep('deleting');
        }}
        className={SECONDARY_BUTTON}
      >
        {t('deleteShort')}
      </button>
    </div>
  );
}

/** The ids of what is shown, space-separated, or undefined when none is. */
const describedBy = (
  parts: readonly (readonly [id: string, shown: boolean])[],
): string | undefined => {
  const ids = parts.filter(([, shown]) => shown).map(([id]) => id);
  return ids.length === 0 ? undefined : ids.join(' ');
};

/**
 * The variation's title in full (R-158), then its standing when given and
 * its learn note under it, muted, in a column that may shrink; while
 * browsing a chevron ends the row, so it reads as a way into the variation.
 * Choosing it opens the variation.
 */
function ChooseButton({
  current,
  title,
  standing,
  learnNote,
  chevron,
  onChoose,
}: {
  readonly current: boolean;
  readonly title: string;
  readonly standing: Standing | undefined;
  readonly learnNote: string | null;
  readonly chevron: boolean;
  readonly onChoose: () => void;
}): JSX.Element {
  const standingId = useId();
  const noteId = useId();
  // Named by its title alone; the standing and the note describe it.
  return (
    <button
      type="button"
      aria-current={current ? 'true' : undefined}
      aria-label={title}
      aria-describedby={describedBy([
        [standingId, standing !== undefined],
        [noteId, learnNote !== null],
      ])}
      onClick={onChoose}
      className={ROW}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="min-w-0 break-words">{title}</span>
        {standing === undefined ? null : (
          <span id={standingId}>
            <StandingLine standing={standing} due={standing.counts.due} />
          </span>
        )}
        {learnNote === null ? null : (
          <span id={noteId} className="text-sm text-fg-muted">
            {learnNote}
          </span>
        )}
      </span>
      {chevron ? (
        <Icon path={FORWARD_ICON} className="size-5 text-fg-muted" />
      ) : null}
    </button>
  );
}

/** A session link's words: its text, and its name with the variation's title. */
type SessionWords =
  | readonly ['practice', 'practiceLabel']
  | readonly ['selfTest', 'selfTestLabel'];

/** One session link of a row, or nothing without a link. */
function SessionLink({
  href,
  title,
  words: [text, label],
}: {
  readonly href: string | null | undefined;
  readonly title: string;
  readonly words: SessionWords;
}): JSX.Element | null {
  const t = useTranslations('repertoires.variations');
  if (href === null || href === undefined) return null;
  return (
    <Link
      href={href}
      aria-label={t(label, { title })}
      className={COMPACT_TONAL}
    >
      {t(text)}
    </Link>
  );
}

/**
 * Practice (R-320) and Test yourself (R-321) over one variation, under its
 * row's title: tonal, as Review is the page's one filled button; named
 * with the variation's title, as every row has them. Nothing without a
 * link.
 */
function SessionLinks({
  practiceHref,
  selfTestHref,
  title,
}: Pick<
  VariationRowProps,
  'practiceHref' | 'selfTestHref' | 'title'
>): JSX.Element | null {
  if ((practiceHref ?? selfTestHref ?? null) === null) return null;
  return (
    <div className="flex flex-wrap gap-2 px-3 pb-2">
      <SessionLink
        href={practiceHref}
        title={title}
        words={['practice', 'practiceLabel']}
      />
      <SessionLink
        href={selfTestHref}
        title={title}
        words={['selfTest', 'selfTestLabel']}
      />
    </div>
  );
}

/**
 * One variation of the list: choosing it opens it (R-275); with a standing
 * it shows the variation's progress (R-225), then any learn note (the
 * variation in progress, or the variation to finish first, R-270). While
 * browsing a chevron ends
 * the row. In builder mode every variation renames in place and deletes
 * after an inline confirmation; the current variation's tint takes its
 * title and its edits together.
 */
export function VariationRow(props: VariationRowProps): JSX.Element {
  const { variation, current, title, name, onChoose, builder, standing } =
    props;
  const learnNote = props.learnNote ?? null;
  const { step, setStep, refs, closeTo } = useRowSteps();
  if (builder !== undefined && step === 'renaming')
    return (
      <RenameForm
        variationId={variation.id}
        name={name}
        builder={builder}
        onDone={closeTo('rename')}
      />
    );
  if (builder !== undefined && step === 'deleting')
    return (
      <DeleteConfirm
        title={title}
        onDelete={() => {
          setStep('idle');
          builder.onDelete(variation.id);
        }}
        onCancel={closeTo('delete')}
      />
    );
  return (
    <div
      className={`flex flex-col rounded-control ${current ? 'bg-sunken' : ''}`}
      data-state={current ? 'current' : undefined}
    >
      <ChooseButton
        current={current}
        title={title}
        standing={standing}
        learnNote={learnNote}
        chevron={builder === undefined}
        onChoose={() => {
          onChoose(variation.id);
        }}
      />
      {builder === undefined ? (
        <SessionLinks
          practiceHref={props.practiceHref}
          selfTestHref={props.selfTestHref}
          title={title}
        />
      ) : (
        <RowEdits
          title={title}
          disabled={builder.disabled}
          refs={refs}
          onStep={setStep}
        />
      )}
    </div>
  );
}
