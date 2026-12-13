import type { JSX, ReactNode } from 'react';

/**
 * Each pill tone's colours. Every pill has a border so all are one height.
 * Status words are neutral outline tags (R-311): a `border` edge and muted
 * text, without a fill, as green fills are for actions only; Overdue keeps
 * the error tone in its text and edge. `learned` and `due` stay the
 * progress colours (docs/design/README.md). Done is a green outline, so it
 * does not read as Mastered's green fill, which Mastered keeps (R-178).
 */
const TONES = {
  overdue: 'border-error text-error',
  neutral: 'border-border text-fg-muted',
  done: 'border-success text-success',
  mastered: 'border-transparent bg-success-subtle text-success',
} as const;

export type PillTone = keyof typeof TONES;

/** The classes of a pill in `tone`, for an element that is not a span. */
export const pillClass = (tone: PillTone): string =>
  `w-fit rounded-pill border px-2 py-0.5 text-sm font-semibold ${TONES[tone]}`;

/**
 * A short status word in a pill: Overdue, Paused, Updated, Done, Mastered.
 * Its tone is also its `data-tone`, so a test reads the state, not the
 * colours.
 */
export function Pill({
  tone,
  children,
}: {
  readonly tone: PillTone;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <span className={pillClass(tone)} data-tone={tone}>
      {children}
    </span>
  );
}
