'use client';

// The typed move (docs/design/training-screen.md, owner 2026-11-25; the
// repertoire page's Edit mode, R-240): below `lg` the field waits behind a
// Type button, so it neither takes the panel's room nor opens the keyboard
// over the board; at `lg` and up it is always shown. The field stays
// mounted while closed (hidden by CSS), so a taken move clears it as on
// desktop.
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { TONAL_BUTTON } from '../buttons';
import { Icon } from '../line-icon';
import { MoveInput } from './move-input';

export interface MoveEntryProps {
  /** As `MoveInput`'s: whether the page took the typed move. */
  readonly onTyped: (text: string) => boolean;
  /** As `MoveInput`'s: the field is disabled (while saving); Type is not. */
  readonly disabled?: boolean;
  /**
   * At `lg` and up the field and the buttons share one row (the repertoire
   * page's board row); otherwise the field has a row of its own.
   */
  readonly oneRowAtLg?: boolean;
  /** Buttons beside Type (the review's Hint, the board row's steps). */
  readonly children?: ReactNode;
}

/** A keyboard: its rounded case, a row of keys and the space bar. */
const KEYBOARD_ICON =
  'M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM7 10h.01M11 10h.01M15 10h.01M7 14h10';

/** The box: the field over the buttons, or beside them from `lg`. */
const boxClass = (oneRowAtLg: boolean): string =>
  oneRowAtLg
    ? 'flex flex-col gap-2 lg:flex-row lg:items-center'
    : 'flex flex-col gap-3';

/** The field's row: hidden below `lg` while closed; growing beside the buttons. */
function fieldClass(open: boolean, oneRowAtLg: boolean): string {
  const shown = open ? 'flex' : 'flex max-lg:hidden';
  return oneRowAtLg ? `${shown} min-w-0 lg:flex-1` : shown;
}

/** The buttons' row: at the row's end on the board row, as without Edit. */
const buttonsClass = (oneRowAtLg: boolean): string =>
  oneRowAtLg ? 'flex flex-wrap justify-end gap-2' : 'flex flex-wrap gap-2';

/** The typed-move field with the buttons beside it, and Type on a phone. */
export function MoveEntry({
  onTyped,
  disabled = false,
  oneRowAtLg = false,
  children,
}: MoveEntryProps): JSX.Element {
  const t = useTranslations('board.moveInput');
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  const close = (): void => {
    if (!open) return;
    setOpen(false);
    toggle.current?.focus();
  };
  const typed = (text: string): boolean => {
    const taken = onTyped(text);
    if (taken) close();
    return taken;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') close();
  };
  return (
    <div className={boxClass(oneRowAtLg)}>
      {/* A row of its own: the field grows across it, not down the panel. */}
      <div onKeyDown={onKeyDown} className={fieldClass(open, oneRowAtLg)}>
        <MoveInput onTyped={typed} inputRef={field} disabled={disabled} />
      </div>
      <div className={buttonsClass(oneRowAtLg)}>
        {children}
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
          className={`${TONAL_BUTTON} gap-2 lg:hidden`}
        >
          <Icon path={KEYBOARD_ICON} />
          {t('type')}
        </button>
      </div>
    </div>
  );
}
