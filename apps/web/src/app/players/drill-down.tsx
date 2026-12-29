'use client';

import {
  facedSide,
  prepSide,
  speedsAmong,
  type GameSpeed,
  type Side,
} from '@mychess/chess';
import { groupByColourAndFamily, type ColourSection } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import type { SearchSnapshot, StartedSearch } from '../../server/fide-search';
import { CARD } from '../surfaces';
import { ColourSwitch } from './colour-switch';
import { OpeningList, type PrepTicks } from './opening-list';
import { tickKey } from './prep-ticks';
import { saveSearch, type PrepChoice } from './saved-search';
import { LEVEL_TITLE } from './share-parts';
import { ShownFor, SpeedChips } from './speed-chips';
import { useDrill, type Drill, type DrillLevel } from './use-drill';
import { usePrepRows, type PrepRowsLoad } from './use-prep-rows';
import { VariationGames } from './variation-games';
import { VariationList } from './variation-list';

type FoundGame = SearchSnapshot['games'][number];

/** Below lg a phone shows one level; from lg every level shows (R-328). */
const PHONE = '(max-width: 63.98rem)';

/** The class that hides a level on a phone unless it is the one shown. */
const shownOnPhone = (level: DrillLevel, own: DrillLevel): string =>
  level === own ? '' : 'max-lg:hidden';

/** The opponent's colour to start with: theirs as the Player left it, else the one they had most. */
const startColour = (
  games: readonly FoundGame[],
  initial: PrepChoice | null,
): Side =>
  // A found game's colour is the searched player's; the Player's side is the other.
  facedSide(initial?.side ?? prepSide(games.map((game) => game.colour)));

/** How many games the opponent had in each colour. */
function countsOf(
  sections: readonly ColourSection<FoundGame>[],
): Record<Side, number> {
  const counts = { white: 0, black: 0 };
  for (const { colour, groups } of sections)
    counts[colour] = groups.reduce((sum, g) => sum + g.games.length, 0);
  return counts;
}

/** Whether a phone shows one level at a time now. */
const onPhone = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;

/** The speed filter (R-313) and the games it lets through; kept out of the address. */
function useSpeedFilter(games: readonly FoundGame[]) {
  const [speed, setSpeed] = useState<GameSpeed | null>(null);
  const shown = useMemo(
    () => (speed === null ? games : games.filter((g) => g.speed === speed)),
    [games, speed],
  );
  return { speed, setSpeed, shown };
}

/** The prep ticks (R-326), kept per side, starting as a restored search left them. */
function usePrepTicks(
  side: Side,
  initial: PrepChoice | null,
): { readonly prep: PrepTicks; readonly ticks: PrepChoice['ticks'] } {
  const [ticks, setTicks] = useState<PrepChoice['ticks']>(initial?.ticks ?? {});
  const prep: PrepTicks = {
    side,
    ticks,
    onTick: (family, ticked) => {
      setTicks({ ...ticks, [tickKey(side, family)]: ticked });
    },
  };
  return { prep, ticks };
}

/**
 * One level's card: on a phone its back link, then its heading, which takes
 * the focus when a phone moves to it.
 */
function Level({
  own,
  level,
  title,
  back,
  onBack,
  children,
}: {
  readonly own: DrillLevel;
  readonly level: DrillLevel;
  readonly title: string;
  /** The level above, named; none for the first. */
  readonly back?: string;
  readonly onBack?: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const was = useRef(level);
  useEffect(() => {
    const moved = was.current !== level;
    was.current = level;
    if (moved && level === own && onPhone()) heading.current?.focus();
  }, [level, own]);
  return (
    <section
      aria-labelledby={titleId}
      className={`${CARD} flex min-w-0 flex-col gap-3 p-4 ${shownOnPhone(level, own)}`}
    >
      {back === undefined ? null : (
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-touch items-center gap-2 self-start font-semibold text-accent lg:hidden"
        >
          <span
            aria-hidden="true"
            className="size-2 rotate-135 border-r-2 border-b-2 border-accent"
          />
          {back}
        </button>
      )}
      <h3 id={titleId} ref={heading} tabIndex={-1} className={LEVEL_TITLE}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Level 3 and 4, once a family is chosen; nothing for a colour with no games. */
function DeeperLevels({
  drill,
  load,
  prep,
}: {
  readonly drill: Drill<FoundGame>;
  readonly load: PrepRowsLoad;
  readonly prep: PrepTicks;
}): JSX.Element | null {
  const t = useTranslations('fide');
  const { family, variation, level, colour } = drill;
  if (family === null) return null;
  const name = family.family ?? t('prep.other');
  const row =
    load.kind === 'rows'
      ? (load.rows.find((r) => r.family === family.family) ?? null)
      : null;
  return (
    <>
      <Level
        own="variations"
        level={level}
        title={t('variationsOf', { family: name })}
        back={t(`openings.${colour}`)}
        onBack={drill.up}
      >
        <VariationList
          family={family}
          chosen={variation}
          onChoose={drill.chooseVariation}
          row={row}
          prep={prep}
        />
      </Level>
      {variation === null ? null : (
        <Level
          own="games"
          level={level}
          title={t('gamesOf', {
            family: name,
            variation: variation.variation ?? t('noVariation'),
          })}
          back={name}
          onBack={drill.up}
        >
          <VariationGames games={variation.games} />
        </Level>
      )}
    </>
  );
}

/**
 * The drill-down of a search's games (R-328), under its `header`: the speed
 * filter and the colour the opponent had, then their openings with the
 * prep ticks and the check (R-326), the chosen opening's variations and the
 * chosen variation's games. Three columns from lg; one level at a time on
 * a phone, its Back going up a level. The filter narrows every level and
 * the prep rows. `initial` brings back a restored search's side and ticks.
 */
export function Drilldown({
  search,
  snapshot,
  header,
  initial,
}: {
  readonly search: StartedSearch;
  readonly snapshot: SearchSnapshot;
  readonly header: ReactNode;
  readonly initial: PrepChoice | null;
}): JSX.Element {
  const { games } = snapshot;
  const { speed, setSpeed, shown } = useSpeedFilter(games);
  const sections = useMemo(() => groupByColourAndFamily(shown), [shown]);
  const drill = useDrill(sections, startColour(games, initial));
  const side = facedSide(drill.colour);
  const { prep, ticks } = usePrepTicks(side, initial);
  const { load, retry } = usePrepRows(side, shown);
  return (
    <>
      <div
        className={`flex flex-col gap-4 ${shownOnPhone(drill.level, 'openings')}`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          {header}
          {games.length === 0 ? null : (
            <SpeedChips
              speeds={speedsAmong(games.map((game) => game.speed))}
              value={speed}
              onChange={(next) => {
                setSpeed(next);
                drill.reset();
              }}
            />
          )}
        </div>
        <ColourSwitch
          colour={drill.colour}
          counts={countsOf(sections)}
          onChange={drill.chooseColour}
        />
      </div>
      <ShownFor level={drill.level} colour={drill.colour} speed={speed} />
      <Columns
        drill={drill}
        load={load}
        prep={prep}
        anyGames={games.length > 0}
        onCheck={() => {
          saveSearch({
            search: { ...search, snapshot },
            prep: { side, ticks },
          });
        }}
        onRetry={retry}
      />
    </>
  );
}

/** The levels: three columns from lg, the current one alone on a phone. */
function Columns({
  drill,
  load,
  prep,
  anyGames,
  onCheck,
  onRetry,
}: {
  readonly drill: Drill<FoundGame>;
  readonly load: PrepRowsLoad;
  readonly prep: PrepTicks;
  readonly anyGames: boolean;
  readonly onCheck: () => void;
  readonly onRetry: () => void;
}): JSX.Element {
  const t = useTranslations('fide');
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)_minmax(0,1.3fr)] lg:items-start">
      <Level
        own="openings"
        level={drill.level}
        title={t(`openings.${drill.colour}`)}
      >
        <OpeningList
          section={drill.section}
          colour={drill.colour}
          chosen={drill.family}
          onChoose={drill.chooseFamily}
          load={load}
          prep={prep}
          anyGames={anyGames}
          onCheck={onCheck}
          onRetry={onRetry}
        />
      </Level>
      <DeeperLevels drill={drill} load={load} prep={prep} />
    </div>
  );
}
