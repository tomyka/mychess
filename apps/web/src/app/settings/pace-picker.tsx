'use client';

import {
  PACE_IDS,
  paceOf,
  settingsOf,
  VARIATIONS_PER_DAY,
  type PaceChoice,
  type PaceId,
} from '@mychess/chess';
import type { TrainingSettings } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useId, useState, type JSX, type ReactNode } from 'react';

/** The limits' field names, as the form sends them and the refusals name them. */
export type LimitName =
  'reviewBudget' | 'breakEvery' | 'learningHold' | 'variationsPerDay';

const LIMIT_NAMES: readonly LimitName[] = [
  'reviewBudget',
  'breakEvery',
  'learningHold',
  'variationsPerDay',
];

/** What the four fields hold, as the player typed it: a blank hold is off. */
type Typed = Record<LimitName, string>;

const typedOf = (s: {
  readonly reviewBudget: number;
  readonly breakEvery: number;
  readonly learningHold: number | null;
  readonly variationsPerDay: number;
}): Typed => ({
  reviewBudget: String(s.reviewBudget),
  breakEvery: String(s.breakEvery),
  learningHold: s.learningHold === null ? '' : String(s.learningHold),
  variationsPerDay: String(s.variationsPerDay),
});

/** The pace the typed numbers sit on: any number that is not whole leaves the paces. */
function paceOfTyped(typed: Typed): PaceChoice {
  return paceOf({
    reviewBudget: Number(typed.reviewBudget),
    breakEvery: Number(typed.breakEvery),
    learningHold: typed.learningHold === '' ? null : Number(typed.learningHold),
    variationsPerDay: Number(typed.variationsPerDay),
  });
}

/** A whole-number field with its label, its range, and a refusal mark. */
function LimitField({
  name,
  value,
  onChange,
  min,
  max,
  invalid,
  statusId,
}: {
  readonly name: LimitName;
  readonly value: string;
  readonly onChange: (value: string) => void;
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
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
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

/** The four paces as a radio group; none is chosen once a number was edited (R-301). */
function PaceChoices({
  current,
  onPick,
}: {
  readonly current: PaceChoice;
  readonly onPick: (pace: PaceId) => void;
}): JSX.Element {
  const t = useTranslations('training.settings.pace');
  const titleId = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={titleId}
      className="flex flex-col gap-2"
    >
      <p id={titleId} className="font-semibold">
        {t('title')}
        {current === 'custom' ? (
          <span className="ml-2 text-sm font-normal text-fg-muted">
            {t('custom')}
          </span>
        ) : null}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {PACE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={current === id}
            onClick={() => {
              onPick(id);
            }}
            className="flex min-h-touch flex-col items-start rounded-control border border-border-strong px-3 py-2 text-left aria-checked:border-accent aria-checked:bg-accent-soft"
          >
            <span className="font-semibold">{t(`${id}.name`)}</span>
            <span className="text-sm text-fg-muted">{t(`${id}.hint`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * "Fine-tune numbers" (#485): a fold under the pace. Folded, its fields are
 * still the form's, so Save sends them; `open` opens it for a refusal.
 */
function FineTune({
  open,
  children,
}: {
  readonly open: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations('settings.training');
  return (
    <details open={open} className="group flex flex-col">
      <summary className="flex min-h-touch cursor-pointer items-center gap-2 font-semibold">
        <span
          aria-hidden="true"
          className="inline-block transition-transform group-open:rotate-90"
        >
          ›
        </span>
        {t('fineTune')}
      </summary>
      <div className="flex flex-col gap-6 pt-2">{children}</div>
    </details>
  );
}

/**
 * The pace picker, then the four numbers it sets in the Fine-tune fold
 * (R-300 to R-303, R-269, #485), with `children` (the learn arrows) last in
 * it: choosing a pace fills the numbers, and editing one leaves the paces
 * for Custom. The fields are the form's, so a save sends what they hold.
 */
export function PaceFields({
  settings,
  invalid,
  statusId,
  children,
}: {
  readonly settings: TrainingSettings;
  readonly invalid: (field: LimitName) => boolean;
  readonly statusId: string;
  readonly children?: ReactNode;
}): JSX.Element {
  const [typed, setTyped] = useState<Typed>(typedOf(settings));
  const set = (name: LimitName) => (value: string) => {
    setTyped((previous) => ({ ...previous, [name]: value }));
  };
  const field = (name: LimitName, min: number, max: number): JSX.Element => (
    <LimitField
      name={name}
      value={typed[name]}
      onChange={set(name)}
      min={min}
      max={max}
      invalid={invalid(name)}
      statusId={statusId}
    />
  );
  return (
    <>
      <PaceChoices
        current={paceOfTyped(typed)}
        onPick={(id) => {
          setTyped(typedOf(settingsOf(id)));
        }}
      />
      <FineTune open={LIMIT_NAMES.some(invalid)}>
        {field('reviewBudget', 10, 100)}
        {field('breakEvery', 5, 50)}
        {field('learningHold', 10, 500)}
        {field(
          'variationsPerDay',
          VARIATIONS_PER_DAY.min,
          VARIATIONS_PER_DAY.max,
        )}
        {children}
      </FineTune>
    </>
  );
}
