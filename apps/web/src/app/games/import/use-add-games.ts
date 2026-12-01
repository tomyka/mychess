import type { SideChoice } from '@mychess/domain';
import { useRef, useState, useTransition, type RefObject } from 'react';
import type { MessageKey } from '../../../i18n/message-key';
import type {
  AddGamesRefusalReason,
  AddGamesSummary,
} from '../../../server/imported-games';
import {
  holding,
  NO_SOURCE,
  shown,
  sourceOf,
  sourceRefusal,
  type HeldSource,
  type Source,
} from '../../pgn-source';
import { addGamesAction } from './actions';

/** What the form says above itself: a catalogue key and the limit it names. */
export interface Notice {
  readonly key: Extract<
    MessageKey,
    AddGamesRefusalReason | 'games.import.noFile'
  >;
  readonly limit?: number;
}

/** `key` with its limit as the text names it (the byte limit in MB). */
function notice(key: Notice['key'], limit?: number): Notice {
  const named = shown({ key, ...(limit === undefined ? {} : { limit }) }).limit;
  return named === undefined ? { key } : { key, limit: named };
}

/** Why the browser will not send `source`, or null when it may. */
function unsendable(source: Source | null): Notice | null {
  if (source === null) return notice('games.import.noFile');
  const refused = sourceRefusal(source);
  return refused === null ? null : notice('pgn.tooLarge', refused.limit);
}

export interface AddGamesForm {
  readonly file: File | null;
  readonly pasted: string;
  readonly side: SideChoice;
  readonly pending: boolean;
  readonly notice: Notice | null;
  readonly summary: AddGamesSummary | null;
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly onFile: (file: File | null) => void;
  readonly onPaste: (text: string) => void;
  readonly onSide: (side: SideChoice) => void;
  readonly onSubmit: () => void;
  /** "Add more": the summary goes, the file chooser is focused. */
  readonly onMore: () => void;
}

/**
 * The add games form's state: the file or pasted text, the side, and what
 * the last upload came to. The browser refuses an empty source or one over
 * the byte limit before sending; the server decides everything else.
 */
export function useAddGames(): AddGamesForm {
  const [held, setHeld] = useState<HeldSource>(NO_SOURCE);
  const [side, onSide] = useState<SideChoice>('auto');
  const [message, setMessage] = useState<Notice | null>(null);
  const [summary, setSummary] = useState<AddGamesSummary | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const clearFileInput = (): void => {
    if (fileRef.current !== null) fileRef.current.value = '';
  };
  const send = async (source: Source): Promise<void> => {
    const text = typeof source === 'string' ? source : await source.text();
    const outcome = await addGamesAction({ text, side });
    if (outcome.ok) {
      clearFileInput();
      setHeld(NO_SOURCE);
      setMessage(null);
      setSummary(outcome.summary);
    } else {
      setSummary(null);
      setMessage(notice(outcome.refusal.reason, outcome.refusal.limit));
    }
  };
  return {
    ...held,
    side,
    pending,
    notice: message,
    summary,
    fileRef,
    onFile: (file) => {
      setHeld(holding(file));
    },
    onPaste: (pasted) => {
      clearFileInput();
      setHeld(holding(pasted));
    },
    onSide,
    onSubmit: () => {
      const source = sourceOf(held);
      const refused = unsendable(source);
      setMessage(refused);
      if (refused === null && source !== null)
        startTransition(() => send(source));
    },
    onMore: () => {
      setSummary(null);
      fileRef.current?.focus();
    },
  };
}
