'use client';

import { gameGroups, type FileGame, type GameGroup } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { FORWARD_ICON, Icon } from '../../line-icon';

const GROUP_TITLE_KEY = {
  other: 'gameGroupOther',
  test: 'gameGroupTests',
  played: 'gameGroupPlayed',
} as const;

/** How much of a group is selected: all, some or none of its games. */
type GroupState = 'all' | 'some' | 'none';

const stateOf = (selected: number, count: number): GroupState => {
  if (selected === 0) return 'none';
  return selected === count ? 'all' : 'some';
};

/**
 * A group's checkbox: checked when all its games are, mixed when some are
 * (indeterminate, and aria-checked="mixed" for assistive technology).
 */
function GroupBox({
  state,
  onChange,
}: {
  readonly state: GroupState;
  readonly onChange: (checked: boolean) => void;
}): JSX.Element {
  const box = useRef<HTMLInputElement>(null);
  const mixed = state === 'some';
  useEffect(() => {
    if (box.current !== null) box.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <input
      ref={box}
      type="checkbox"
      checked={state === 'all'}
      aria-checked={mixed ? 'mixed' : undefined}
      onChange={() => {
        onChange(state !== 'all');
      }}
      className="size-5 shrink-0 accent-accent"
    />
  );
}

/** The divergence of a game's line: its move in bold, or the game holding it. */
function LineMove({ game }: { readonly game: FileGame }): JSX.Element {
  const t = useTranslations('repertoires.import');
  const { move, within } = game.line;
  if (move !== null) return <strong className="font-semibold">{move}</strong>;
  return (
    <span className="text-fg-muted">
      {within === null ? null : t('gameWithin', { game: within })}
    </span>
  );
}

/**
 * One game: its checkbox, its number in the file (as skipped games cite
 * it), its name when it has one, the moves just before where it leaves the
 * group's earlier games, muted, then that move in bold, and its length in
 * full moves (R-325). The whole row is the 44px target.
 */
function GameRow({
  game,
  checked,
  onChange,
}: {
  readonly game: FileGame;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): JSX.Element {
  const t = useTranslations('repertoires.import');
  const { lead, fullMoves } = game.line;
  return (
    <li>
      <label className="flex min-h-touch cursor-pointer items-start gap-3 px-3 py-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.currentTarget.checked);
          }}
          className="mt-0.5 size-5 shrink-0 accent-accent"
        />
        <span className="w-7 shrink-0 text-right text-fg-muted tabular-nums">
          {game.game}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          {game.name === null ? null : (
            <span className="w-full break-words">{game.name}</span>
          )}
          <span className="min-w-0 break-words">
            {lead === '' ? null : (
              <span className="text-fg-muted">{`${lead} `}</span>
            )}
            <LineMove game={game} />
          </span>
          <span className="ml-auto text-sm whitespace-nowrap text-fg-muted tabular-nums">
            {t('gameMoves', { count: fullMoves })}
          </span>
        </span>
      </label>
    </li>
  );
}

/** A group's title: its opening's name, else what it holds. */
function useGroupTitle(): (group: GameGroup) => string {
  const t = useTranslations('repertoires.import');
  return (group) =>
    group.kind === 'opening'
      ? (group.name ?? '')
      : t(GROUP_TITLE_KEY[group.kind]);
}

interface GroupProps {
  readonly group: GameGroup;
  /** The file's games by number. */
  readonly games: ReadonlyMap<number, FileGame>;
  readonly chosen: ReadonlySet<number>;
  readonly open: boolean;
  readonly onOpen: () => void;
  /** Selects or unselects the group's games. */
  readonly onSelectGroup: (on: boolean) => void;
  readonly onSelectGame: (game: number, on: boolean) => void;
}

/**
 * A group's heading (R-325): its checkbox and title, with the opening's
 * ECO code muted, then how many of its games are selected and the button
 * that shows or hides them.
 */
function GroupHeading({
  group,
  chosen,
  open,
  onOpen,
  onSelectGroup,
  listId,
}: Omit<GroupProps, 'games' | 'onSelectGame'> & {
  readonly listId: string;
}): JSX.Element {
  const t = useTranslations('repertoires.import');
  const title = useGroupTitle()(group);
  const count = group.games.length;
  const selected = group.games.filter((n) => chosen.has(n)).length;
  return (
    <div className="flex min-h-touch items-stretch bg-accent-subtle">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2">
        <GroupBox state={stateOf(selected, count)} onChange={onSelectGroup} />
        <span className="min-w-0 font-semibold break-words">
          {title}
          {group.eco === null ? null : (
            <span className="ml-2 text-sm font-normal text-fg-muted">
              {group.eco}
            </span>
          )}
        </span>
      </label>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={t('gameGroupToggle', { group: title, selected, count })}
        onClick={onOpen}
        className="flex min-h-touch min-w-touch shrink-0 items-center justify-end gap-1 px-3 text-sm whitespace-nowrap text-fg-muted tabular-nums"
      >
        {t('gameGroupCount', { selected, count })}
        <Icon
          path={FORWARD_ICON}
          className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`}
        />
      </button>
    </div>
  );
}

/** A group: its heading, and its games while it is open. */
function GroupSection(props: GroupProps): JSX.Element {
  const { group, games, chosen, open, onSelectGame } = props;
  const listId = useId();
  return (
    <li>
      <GroupHeading {...props} listId={listId} />
      {open ? (
        <ul
          id={listId}
          className="divide-y divide-border border-t border-border"
        >
          {group.games.flatMap((number) => {
            const game = games.get(number);
            return game === undefined
              ? []
              : [
                  <GameRow
                    key={number}
                    game={game}
                    checked={chosen.has(number)}
                    onChange={(on) => {
                      onSelectGame(number, on);
                    }}
                  />,
                ];
          })}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Select all or none. When it would change nothing it is unavailable, not
 * pending, so aria-disabled and a guarded click (buttons.ts), and no
 * preview is sent.
 */
function SelectButton({
  unavailable,
  onClick,
  children,
}: {
  readonly unavailable: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-disabled={unavailable ? true : undefined}
      onClick={() => {
        if (!unavailable) onClick();
      }}
      className={SECONDARY_BUTTON}
    >
      {children}
    </button>
  );
}

export interface GameChoiceProps {
  /** The file's valid games, in file order. */
  readonly games: readonly FileGame[];
  /** The numbers of the games selected. */
  readonly selected: readonly number[];
  /** The Player changed the selection to `selected`, in file order. */
  readonly onSelect: (selected: readonly number[]) => void;
}

/** How many of the file's games are selected, and Select all / none. */
function SelectionBar({
  numbers,
  selected,
  onSelect,
}: {
  /** The file's games' numbers, in file order. */
  readonly numbers: readonly number[];
  /** How many of them are selected. */
  readonly selected: number;
  readonly onSelect: (selected: readonly number[]) => void;
}): JSX.Element {
  const t = useTranslations('repertoires.import');
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-fg-muted tabular-nums">
        {t('gamesSelected', { selected, count: numbers.length })}
      </p>
      <div className="flex gap-2">
        <SelectButton
          unavailable={selected === numbers.length}
          onClick={() => {
            onSelect(numbers);
          }}
        >
          {t('gamesAll')}
        </SelectButton>
        <SelectButton
          unavailable={selected === 0}
          onClick={() => {
            onSelect([]);
          }}
        >
          {t('gamesNone')}
        </SelectButton>
      </div>
    </div>
  );
}

/** The keys of the groups with a selected game: those open at first. */
const openAtFirst = (
  groups: readonly GameGroup[],
  chosen: ReadonlySet<number>,
): ReadonlySet<string> =>
  new Set(
    groups
      .filter((group) => group.games.some((n) => chosen.has(n)))
      .map((group) => group.key),
  );

/** `keys` with `key` added, or taken out when it is there. */
function toggled(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

/**
 * The file's games to choose from (R-324), grouped by opening, tests and
 * played games last (R-325): each group with a checkbox for all its games
 * and its selected count, open at first when it has a selected game. Above
 * them how many are selected, and Select all / none. A long list scrolls in
 * its own box so the rest of the summary stays near.
 */
export function GameChoice({
  games,
  selected,
  onSelect,
}: GameChoiceProps): JSX.Element {
  const t = useTranslations('repertoires.import');
  const chosen = new Set(selected);
  const groups = gameGroups(games);
  const byNumber = new Map(games.map((game) => [game.game, game] as const));
  const [open, setOpen] = useState(() => openAtFirst(groups, chosen));
  const numbers = games.map((game) => game.game);
  const choose = (picked: ReadonlySet<number>, on: boolean): void => {
    onSelect(numbers.filter((n) => (picked.has(n) ? on : chosen.has(n))));
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-base font-semibold">{t('gamesTitle')}</legend>
      <SelectionBar
        numbers={numbers}
        selected={numbers.filter((n) => chosen.has(n)).length}
        onSelect={onSelect}
      />
      <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-card border border-border md:max-h-[32rem]">
        {groups.map((group) => (
          <GroupSection
            key={group.key}
            group={group}
            games={byNumber}
            chosen={chosen}
            open={open.has(group.key)}
            onOpen={() => {
              setOpen((keys) => toggled(keys, group.key));
            }}
            onSelectGroup={(on) => {
              choose(new Set(group.games), on);
            }}
            onSelectGame={(game, on) => {
              choose(new Set([game]), on);
            }}
          />
        ))}
      </ul>
    </fieldset>
  );
}
