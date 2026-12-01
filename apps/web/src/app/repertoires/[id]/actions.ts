'use server';

// The repertoire page's actions. Each authenticates, parses its input and
// hands it to the use case that decides. A builder edit decides in
// editRepertoire (the owner and the version through the domain, the change
// through chess, under the row lock it takes through the own scope). Rename
// and delete first ask ownRepertoire (the domain's access rule, enforced
// again by the owner filter in the query), then save. The viewer is always
// the session account.
import type { EditRefusal, RepertoireGraph } from '@mychess/chess';
import {
  deleteRepertoire,
  editRepertoire,
  renameRepertoire,
  setPersonalNote,
} from '@mychess/db';
import {
  REPERTOIRE_ISSUES,
  REPERTOIRE_REFUSALS,
  repertoireNameSchema,
  type RepertoireAccessRefusal,
  type RepertoireLimitRefusal,
} from '@mychess/domain';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { VariationNames } from '../../../lib/variation-label';
import { repertoireDeletedRoute } from '../../../lib/routes';
import { variationNamesOf } from '../../../server/variation-names';
import { getDb } from '../../../server/db';
import { refusalOf } from '../../../server/parse-refusal';
import { refusalState } from '../../../server/refusal-state';
import { parsePersonalNote } from '../../../server/personal-note-input';
import {
  editRequestSchema,
  INVALID_EDIT,
} from '../../../server/repertoire-edit';
import { ownRepertoire } from '../../../server/repertoires';
import { requireOnboarded } from '../../../server/session';
import type { NoteOutcome } from '../../repertoire-view';

type NotFoundKey = typeof REPERTOIRE_REFUSALS.notFound;

/**
 * Sets or (with '') removes the viewer's own private note on a move of a
 * repertoire they may keep notes on (R-21: a note is the viewer's, in
 * either mode). setPersonalNote decides, in its own transaction, that they
 * may and that the note is on one of its moves; removing one works on any
 * key (decision 11).
 */
export async function savePersonalNoteAction(
  input: unknown,
): Promise<NoteOutcome> {
  const account = await requireOnboarded();
  const request = parsePersonalNote(input);
  if (!request.ok) return { ok: false, refusal: request.refusal.reason };
  const saved = await setPersonalNote(getDb(), {
    ...request.value,
    playerId: account.id,
    now: new Date(),
  });
  return saved.ok ? { ok: true } : { ok: false, refusal: saved.refusal.reason };
}

/** What the rename form shows after a submit. */
export interface RenameState {
  readonly refusal?:
    | typeof REPERTOIRE_ISSUES.nameBlank
    | typeof REPERTOIRE_ISSUES.nameTooLong
    | NotFoundKey;
  readonly saved?: boolean;
}

const renameSchema = z.object({
  repertoireId: z.uuid(REPERTOIRE_REFUSALS.notFound),
  name: repertoireNameSchema,
});

const RENAME_KEYS: readonly NonNullable<RenameState['refusal']>[] = [
  REPERTOIRE_ISSUES.nameBlank,
  REPERTOIRE_ISSUES.nameTooLong,
  REPERTOIRE_REFUSALS.notFound,
];

/** A form field as text; a missing one is empty. */
const field = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** Renames the owner's repertoire (no version bump, decision 10). */
export async function renameRepertoireAction(
  _previous: RenameState,
  form: FormData,
): Promise<RenameState> {
  const account = await requireOnboarded();
  const request = renameSchema.safeParse({
    repertoireId: field(form, 'repertoireId'),
    name: field(form, 'name'),
  });
  if (!request.success) {
    return {
      refusal: refusalOf(
        request.error,
        RENAME_KEYS,
        REPERTOIRE_REFUSALS.notFound,
      ),
    };
  }
  const own = await ownRepertoire(account, request.data.repertoireId, 'edit');
  if (!own.ok) return { refusal: own.refusal.reason };
  // The write checks ownership again: a repertoire deleted since is refused.
  const renamed = await renameRepertoire(getDb(), {
    id: request.data.repertoireId,
    ownerId: account.id,
    name: request.data.name,
    now: new Date(),
  });
  if (!renamed.ok) return { refusal: renamed.refusal.reason };
  refresh();
  return { saved: true };
}

/** What the delete confirmation shows after a submit. */
export interface DeleteState {
  readonly refusal?: NotFoundKey;
}

/**
 * Deletes the owner's repertoire with its variations, moves and the notes on
 * it, then goes to My repertoires, which says it was deleted.
 */
export async function deleteRepertoireAction(
  _previous: DeleteState,
  form: FormData,
): Promise<DeleteState> {
  const account = await requireOnboarded();
  const own = await ownRepertoire(account, form.get('repertoireId'), 'edit');
  if (!own.ok) return { refusal: own.refusal.reason };
  const deleted = await deleteRepertoire(
    getDb(),
    own.value.repertoire.id,
    account.id,
    new Date(),
  );
  if (!deleted.ok) return { refusal: deleted.refusal.reason };
  redirect(repertoireDeletedRoute);
}

/**
 * What one builder edit came to: the saved graph, or a catalogue key and
 * the limit it names when it is one (R-162).
 */
export type EditOutcome =
  | {
      readonly ok: true;
      readonly graph: RepertoireGraph;
      readonly version: number;
      /** What titles the edited variations now (R-104, R-158). */
      readonly names: VariationNames;
    }
  | {
      readonly ok: false;
      readonly refusal: EditRefusalKey;
      readonly limit?: number;
    };

const EDIT_ISSUES = [
  REPERTOIRE_ISSUES.variationNameBlank,
  REPERTOIRE_ISSUES.variationNameTooLong,
  REPERTOIRE_ISSUES.commentTooLong,
] as const;

/** Every catalogue key a builder edit can be refused with. */
type EditRefusalKey =
  | (typeof EDIT_ISSUES)[number]
  | typeof INVALID_EDIT
  | RepertoireAccessRefusal['reason']
  | EditRefusal['reason']
  | typeof REPERTOIRE_REFUSALS.stale
  | RepertoireLimitRefusal['reason'];

const refused = (refusal: EditRefusalKey): EditOutcome => ({
  ok: false,
  refusal,
});

/** A name or comment issue is said so; anything else reads as an invalid edit. */
const editIssue = (error: z.ZodError): EditRefusalKey =>
  refusalOf<EditRefusalKey>(error, EDIT_ISSUES, INVALID_EDIT);

/**
 * One builder edit: authenticate, parse, and let editRepertoire decide and
 * save it in one transaction (not found, then stale, then the chess
 * refusal, then the R-162 move limit; nothing is written on any refusal).
 */
export async function editRepertoireAction(
  input: unknown,
): Promise<EditOutcome> {
  const account = await requireOnboarded();
  const request = editRequestSchema.safeParse(input);
  if (!request.success) return refused(editIssue(request.error));
  const { repertoireId, version, op } = request.data;
  const edited = await editRepertoire(getDb(), {
    id: repertoireId,
    viewer: account,
    expectedVersion: version,
    change: { kind: 'edit', op },
    now: new Date(),
  });
  if (!edited.ok) return { ok: false, ...refusalState(edited.refusal) };
  const { graph } = edited.value;
  return {
    ok: true,
    graph,
    version: edited.value.version,
    names: variationNamesOf(graph),
  };
}
