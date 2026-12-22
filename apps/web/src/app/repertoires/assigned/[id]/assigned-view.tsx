'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, type JSX } from 'react';
import type { MessageKey } from '../../../../i18n/message-key';
import {
  assignedForkRoute,
  assignedManageRoute,
  ROUTES,
} from '../../../../lib/routes';
import type { AssignedRepertoirePage } from '../../../../server/assignment-pages';
import type { RepertoireGap } from '../../../../lib/repertoire-gaps';
import type { RepertoireTraining } from '../../../../lib/repertoire-training';
import { SECONDARY_BUTTON } from '../../../buttons';
import { DeadlineLate } from '../../../deadline-late';
import {
  GapsSection,
  PersonalNote,
  RepertoireShell,
  RepertoireTopBar,
  shownGapCount,
  SummaryLine,
  useBrowseView,
  useNotes,
  type Notes,
  type PanelContent,
  type RepertoireView,
  type ScreenMessage,
} from '../../../repertoire-view';
import { markSeenAction, setPersonalNoteAction } from './actions';
import { ChangesSummary } from './changes-summary';

/** What the board says for a move the variation lacks: the coach's to change. */
const NOT_IN_VARIATION: MessageKey = 'assignment.notInVariation';

/**
 * Beside "this is your coach's repertoire" (#320): the way to a Fork, a
 * copy the player can change, on the Repertoire screen with its question
 * open. Not a Fork offer (R-44, R-130), which follows an unlink.
 */
function ForkLink({ id }: { readonly id: string }): JSX.Element {
  const t = useTranslations('assignment.fork');
  return (
    <Link
      href={assignedForkRoute(id)}
      className={`${SECONDARY_BUTTON} self-start`}
    >
      {t('label')}
    </Link>
  );
}

/** The header (spec, Header): back to Repertoires, the name and More. */
function AssignedTopBar({
  data,
}: {
  readonly data: AssignedRepertoirePage;
}): JSX.Element {
  const t = useTranslations('nav');
  const { id, name } = data.repertoire;
  return (
    <RepertoireTopBar
      back={{ href: ROUTES.repertoires, parent: t('repertoires') }}
      name={name}
      moreHref={assignedManageRoute(id)}
    />
  );
}

interface AssignedViewProps {
  readonly data: AssignedRepertoirePage;
  /** The page's day, `YYYY-MM-DD` in Vilnius, for the days left. */
  readonly today: string;
  /**
   * The player's training of it, as the page loaded (R-142, R-206): its
   * loader gives its progress but nothing to train while paused (R-46,
   * R-228).
   */
  readonly training?: RepertoireTraining | null;
  /** The variation it opens on (`?variation=`); none, or one it lacks, opens the list. */
  readonly variationId?: string | null;
  /**
   * Its gaps from the player's own games, ranked (R-323): read-only, as the
   * player cannot change it (R-21); none by default.
   */
  readonly gaps?: readonly RepertoireGap[];
}

/**
 * The summary line, first in the panel, and the status strip: who
 * assigned it, its deadline and badges; then, when the player would finish
 * learning it after the deadline, how late and the raise (R-317).
 */
function AssignedSummary({
  props: { data, today, training, gaps },
  state,
}: {
  readonly props: AssignedViewProps;
  readonly state: RepertoireView['state'];
}): JSX.Element {
  const late = training?.late ?? null;
  return (
    <div className="flex flex-col gap-2">
      <SummaryLine
        training={training ?? undefined}
        state={state}
        gaps={shownGapCount(data.graph, gaps ?? [])}
        assignment={{
          coachName: data.coachName,
          deadline: data.deadline,
          today,
          overdue: data.overdue,
          paused: data.paused,
        }}
      />
      {late === null ? null : (
        <DeadlineLate repertoireId={data.repertoire.id} late={late} />
      )}
    </div>
  );
}

/**
 * What the player sees in the panel: the summary line, what changed since
 * the last visit, the coach's comments as coach notes (R-102), the
 * player's own note under each (R-21), and the gaps from the player's own
 * games, read-only (R-323).
 */
function useAssignedPanel(
  props: AssignedViewProps,
  notes: Notes,
  state: RepertoireView['state'],
): PanelContent {
  const t = useTranslations();
  const { data } = props;
  return {
    summary: {
      line: <AssignedSummary props={props} state={state} />,
      changes: (
        <ChangesSummary
          graph={data.graph}
          changes={data.changes}
          names={data.names}
        />
      ),
    },
    training: props.training,
    gaps: <GapsSection graph={data.graph} gaps={props.gaps ?? []} />,
    empty: (
      <p className="text-fg-muted">{t('repertoires.panel.emptyBrowse')}</p>
    ),
    comment: { label: t('coachNote.byCoach', { name: data.coachName }) },
    notes: {
      byMove: notes.byMove,
      render: (key) => (
        <PersonalNote
          key={key}
          initial={notes.byMove[key] ?? ''}
          onSaveNote={notes.save(key)}
        />
      ),
    },
  };
}

/**
 * A repertoire the player has from their coach (R-15, R-21): the board,
 * variations and moves read-only, the coach's comments and the player's own
 * notes. Pause, Download PGN and "make my own copy" are on its Repertoire
 * screen (R-226). Opening it marks the version shown seen, so "Updated"
 * and the summary show once (R-133).
 */
export function AssignedView(props: AssignedViewProps): JSX.Element {
  const { data } = props;
  const { id, version } = data.repertoire;
  const view = useBrowseView(
    data.graph,
    data.repertoire.side,
    NOT_IN_VARIATION,
    props.variationId ?? null,
  );
  const notes = useNotes(data.notes, (moveKey, text) =>
    setPersonalNoteAction({ repertoireId: id, moveKey, text }),
  );
  const panel = useAssignedPanel(props, notes, view.state);
  useEffect(() => {
    markSeenAction({ repertoireId: id, seenVersion: version }).catch(
      () => undefined,
    );
  }, [id, version]);
  return (
    <RepertoireShell
      topBar={<AssignedTopBar data={data} />}
      name={data.repertoire.name}
      names={data.names}
      view={view}
      panel={panel}
      statusAction={(message: ScreenMessage) =>
        message.key === NOT_IN_VARIATION ? <ForkLink id={id} /> : null
      }
    />
  );
}
