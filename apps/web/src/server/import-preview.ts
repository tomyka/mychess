import 'server-only';
// The PGN import's use cases (R-64, R-66, R-101), shared by the preview and
// the confirm action. Both re-import the uploaded text, so every R-66 limit
// is checked on the server whatever the browser did, and the confirm never
// trusts a preview. The preview of adding to a repertoire reads it through
// ownRepertoire (the domain's access rule, enforced again by the owner
// filter in the query) and merges in memory; what the summary shows is
// chess's `importPreview`. The confirm decides in editRepertoire under the
// row lock: owner, then the version the preview showed (decision 6), then
// the merge, refused when nothing in the file can be added (R-115). An
// account runs at most thirty previews (R-208) and ten confirms (R-119) a
// minute, counted apart and before the text is read; the file is parsed and
// checked against its limits (R-66) before the lock is taken.
// The account's repertoire limits (R-162) refuse a new repertoire past 50
// and a graph past 5,000 moves: the preview asks the domain up front, and
// createRepertoire or editRepertoire decide again at the confirm.
// Both import only the games the request selects (R-324; the default
// selection when it sends none): a preview of no game lists the file's games
// with Import refused, and a confirm of none is refused.
import {
  importPgn,
  importPreview,
  mergeInto,
  suggestedRepertoireName,
  suggestedSide as sideToSuggest,
  SIDES,
  type ImportAddition,
  type ImportedRepertoire,
  type ImportPreviewBody,
  type LimitRefusal,
  type MergedRepertoire,
  type NothingToAdd,
  PGN_LIMITS,
  type SelectionRefusal,
  type Side,
  unselectedPreview,
} from '@mychess/chess';
import {
  countRateLimited,
  createRepertoire,
  editRepertoire,
  mayAddRepertoire,
  type LoadedRepertoire,
} from '@mychess/db';
import {
  canHoldMoves,
  IMPORT_PREVIEW_RATE_LIMIT,
  IMPORT_RATE_LIMIT,
  importPreviewRateKey,
  importRateKey,
  REPERTOIRE_ISSUES,
  REPERTOIRE_NAME_MAX,
  REPERTOIRE_REFUSALS,
  repertoireNameSchema,
  type Account,
  type RateRefusal,
  type RateRule,
  type RepertoireLimitRefusal,
} from '@mychess/domain';
import { z } from 'zod';
import { variationLabelOf } from './variation-names';
import { getDb } from './db';
import { refusalOf } from './parse-refusal';
import { ownRepertoire } from './repertoires';

/** The existing repertoire a preview was merged into. */
export interface ImportTarget {
  readonly id: string;
  readonly name: string;
  /** The version the merge was computed from; the confirm sends it back. */
  readonly version: number;
  /**
   * What the merge adds to it: variations, moves, and the moves already
   * there that gain a comment or NAGs (R-176).
   */
  readonly added: ImportAddition;
}

/** What the import summary shows before the player confirms (R-64). */
export interface ImportPreview extends Omit<ImportPreviewBody, 'added'> {
  readonly target: ImportTarget | null;
  /**
   * The side the file looks like a repertoire for, when it is not the one
   * chosen (#364, R-214): most games lost second answers, and fewer would
   * as that side. Null when the chosen side fits.
   */
  readonly suggestedSide: Side | null;
  /**
   * The name a new repertoire is suggested: the Event tag every game
   * shares, else the file's name without its extension, else ''.
   */
  readonly suggestedName: string;
}

const PGN_UNREADABLE = 'pgn.unreadable';
const GAME_NOT_IN_FILE = 'pgn.gameNotInFile';

/** The previews (R-208) or the confirms (R-119) a minute, refused. */
type RateKey =
  typeof IMPORT_PREVIEW_RATE_LIMIT.reason | typeof IMPORT_RATE_LIMIT.reason;

/** Every refusal an import can come to; each is a message-catalogue key. */
export type ImportRefusalKey =
  | LimitRefusal['reason']
  | RateKey
  | 'pgn.noValidGames'
  | NothingToAdd['reason']
  | SelectionRefusal['reason']
  | typeof PGN_UNREADABLE
  | 'repertoire.sideMismatch'
  | (typeof REPERTOIRE_REFUSALS)[keyof typeof REPERTOIRE_REFUSALS]
  | typeof REPERTOIRE_ISSUES.nameBlank
  | typeof REPERTOIRE_ISSUES.nameTooLong
  | typeof REPERTOIRE_ISSUES.sideInvalid;

/**
 * A limit an import breaks: the file's (R-66), the previews or confirms a
 * minute (R-208, R-119) or the account's repertoires (R-162).
 */
type LimitKey =
  LimitRefusal['reason'] | RateKey | RepertoireLimitRefusal['reason'];

/** A refusal that names no limit. */
type PlainKey = Exclude<ImportRefusalKey, LimitKey>;

/**
 * Why an import is refused, in the shape the domain gives it: a key, and
 * the limit broken when it is a limit (bytes, games, depth or half-moves,
 * R-66, R-119; the previews or confirms a minute, R-208, R-119; or
 * repertoires or moves, R-162).
 */
type ImportRefusal =
  | LimitRefusal
  | RateRefusal<RateKey>
  | RepertoireLimitRefusal
  | { readonly reason: PlainKey };

export interface ImportRefused {
  readonly ok: false;
  readonly refusal: ImportRefusal;
}

export type PreviewOutcome =
  { readonly ok: true; readonly preview: ImportPreview } | ImportRefused;

/**
 * A preview before the side check and the suggested name: what the import
 * and merge give.
 */
type PreviewBody = Omit<ImportPreview, 'suggestedSide' | 'suggestedName'>;

type BodyOutcome =
  { readonly ok: true; readonly preview: PreviewBody } | ImportRefused;

/** An import done: the repertoire, and the first variation it brought. */
interface Imported {
  readonly ok: true;
  readonly id: string;
  readonly variationId: string | null;
}

export type ConfirmOutcome = Imported | ImportRefused;

const REQUEST_KEYS: readonly PlainKey[] = [
  PGN_UNREADABLE,
  GAME_NOT_IN_FILE,
  REPERTOIRE_ISSUES.nameBlank,
  REPERTOIRE_ISSUES.nameTooLong,
  REPERTOIRE_ISSUES.sideInvalid,
  REPERTOIRE_REFUSALS.stale,
];

/** A game of the file by its 1-based number, within the R-66 game limit. */
const gameNumber = z
  .number(GAME_NOT_IN_FILE)
  .int(GAME_NOT_IN_FILE)
  .min(1, GAME_NOT_IN_FILE)
  .max(PGN_LIMITS.games, GAME_NOT_IN_FILE);

const fileFields = {
  text: z.string(PGN_UNREADABLE),
  side: z.enum(SIDES, REPERTOIRE_ISSUES.sideInvalid),
  /**
   * The games to import by number (R-324); none sent is the default
   * selection, every game but tests and played games. A number past the
   * file's games is refused by the import.
   */
  selected: z
    .array(gameNumber, GAME_NOT_IN_FILE)
    .max(PGN_LIMITS.games, GAME_NOT_IN_FILE)
    .optional(),
};

const repertoireId = z.uuid(REPERTOIRE_REFUSALS.notFound);

const previewRequestSchema = z.object({
  ...fileFields,
  into: repertoireId.optional(),
  /** The file's name, to suggest the repertoire's from; none for pasted text. */
  fileName: z.string().optional().catch(undefined),
});

const confirmRequestSchema = z.object({
  ...fileFields,
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('new'), name: repertoireNameSchema }),
    z.object({
      kind: z.literal('existing'),
      id: repertoireId,
      version: z
        .number(REPERTOIRE_REFUSALS.stale)
        .int(REPERTOIRE_REFUSALS.stale)
        .positive(REPERTOIRE_REFUSALS.stale),
    }),
  ]),
});

/** What a confirm request sends, before the server parses it. */
export type ConfirmRequestInput = z.input<typeof confirmRequestSchema>;

type ExistingTarget = Extract<
  z.infer<typeof confirmRequestSchema>['target'],
  { kind: 'existing' }
>;

const refused = (refusal: ImportRefusal): ImportRefused => ({
  ok: false,
  refusal,
});

/** A malformed request's refusal: its first known issue, else not found. */
const requestRefused = (error: z.ZodError): ImportRefused =>
  refused({
    reason: refusalOf(error, REQUEST_KEYS, REPERTOIRE_REFUSALS.notFound),
  });

/** A preview's or a confirm's counter: apart, as R-208 limits them apart. */
interface ImportCounter {
  readonly rule: RateRule<RateKey>;
  readonly key: (accountId: string) => string;
}

const PREVIEWS: ImportCounter = {
  rule: IMPORT_PREVIEW_RATE_LIMIT,
  key: importPreviewRateKey,
};
const CONFIRMS: ImportCounter = {
  rule: IMPORT_RATE_LIMIT,
  key: importRateKey,
};

/**
 * Counts one preview (R-208) or confirm (R-119) of `account` on its own
 * counter; refused over that counter's limit.
 */
async function withinRateLimit(
  account: Account,
  counter: ImportCounter,
  now: Date,
): Promise<ImportRefused | null> {
  const counted = await countRateLimited(
    getDb(),
    counter.key(account.id),
    counter.rule,
    now,
  );
  return counted.ok ? null : refused(counted.refusal);
}

type ImportedFile =
  { readonly ok: true; readonly value: ImportedRepertoire } | ImportRefused;

type FileRequest = Pick<
  z.infer<typeof previewRequestSchema>,
  'text' | 'side' | 'selected'
>;

/**
 * The uploaded text imported for `side`, with the games selected (the
 * default selection when none is sent, R-324), or the import's result
 * refusal as is.
 */
const importSelected = (file: FileRequest): ReturnType<typeof importPgn> =>
  importPgn(file.text, file.side, file.selected ?? 'default');

/**
 * The uploaded text imported, or the R-66 / R-64 / R-324 refusal by its
 * reason alone.
 */
function importFile(file: FileRequest): ImportedFile {
  const imported = importSelected(file);
  if (imported.ok) return imported;
  const { refusal } = imported;
  return refused(
    refusal.reason === 'pgn.noGameSelected'
      ? { reason: refusal.reason }
      : refusal,
  );
}

/**
 * Chess's preview with the repertoire it was merged into, if any, as the
 * target, which carries what the merge adds.
 */
function withTarget(
  { added, ...body }: ImportPreviewBody,
  into: LoadedRepertoire | null,
): PreviewBody {
  if (added === null || into === null) return { ...body, target: null };
  const { id, name, version } = into.repertoire;
  return { ...body, target: { id, name, version, added } };
}

/** A new repertoire's preview: the import as it stands, titled as on its page. */
const newPreview = (imported: ImportedRepertoire): PreviewBody =>
  withTarget(
    importPreview({ imported, merge: null, title: variationLabelOf }),
    null,
  );

/** The preview of adding `imported` to `loaded`, titled as on its page. */
const mergedPreview = (
  loaded: LoadedRepertoire,
  imported: ImportedRepertoire,
  merged: MergedRepertoire,
): PreviewBody =>
  withTarget(
    importPreview({
      imported,
      merge: { before: loaded.graph, merged },
      title: variationLabelOf,
    }),
    loaded,
  );

type Merged =
  | {
      readonly ok: true;
      readonly loaded: LoadedRepertoire;
      readonly merged: MergedRepertoire;
    }
  | ImportRefused;

/**
 * The preview's merge: `imported` merged in memory into the account's
 * repertoire `id`, which it may edit, refused when it would grow past the
 * R-162 move limit. Nothing is saved; the confirm decides again in
 * editRepertoire.
 */
async function mergeIntoOwn(
  account: Account,
  id: string,
  imported: ImportedRepertoire,
): Promise<Merged> {
  const own = await ownRepertoire(account, id, 'edit');
  if (!own.ok) return refused(own.refusal);
  const merged = mergeInto(own.value.graph, imported);
  if (!merged.ok) return refused(merged.refusal);
  const fits = canHoldMoves(account, {
    before: own.value.graph.moves.length,
    after: merged.value.graph.moves.length,
  });
  if (!fits.ok) return refused(fits.refusal);
  return { ok: true, loaded: own.value, merged: merged.value };
}

/**
 * A new repertoire's preview, refused up front when the account may not
 * add one or the import holds more moves than one may (R-162).
 */
async function previewNew(
  account: Account,
  imported: ImportedRepertoire,
): Promise<BodyOutcome> {
  const room = await mayAddRepertoire(getDb(), account);
  if (!room.ok) return refused(room.refusal);
  const moves = imported.graph.moves.length;
  const fits = canHoldMoves(account, { before: 0, after: moves });
  if (!fits.ok) return refused(fits.refusal);
  return { ok: true, preview: newPreview(imported) };
}

/**
 * What an upload would import (R-64): into a new repertoire, or (`into`)
 * merged into one of the account's repertoires of the same side (R-101).
 */
export async function previewImport(
  account: Account,
  input: unknown,
  now: Date,
): Promise<PreviewOutcome> {
  const limited = await withinRateLimit(account, PREVIEWS, now);
  if (limited !== null) return limited;
  const request = previewRequestSchema.safeParse(input);
  if (!request.success) return requestRefused(request.error);
  const { text, fileName } = request.data;
  const body = await previewFile(account, request.data);
  if (!body.ok) return body;
  const suggestedName = suggestedRepertoireName(
    text,
    fileName ?? null,
    REPERTOIRE_NAME_MAX,
  );
  return { ok: true, preview: { ...body.preview, suggestedName } };
}

/** A preview before the suggested name. */
type SidedOutcome =
  | {
      readonly ok: true;
      readonly preview: Omit<ImportPreview, 'suggestedName'>;
    }
  | ImportRefused;

/**
 * The preview of the request's selected games, with the side they suggest
 * (R-214). A selection of no game is still previewed (R-324): the file's
 * games listed, nothing to import, and Import refused, so the Player can
 * select again.
 */
async function previewFile(
  account: Account,
  file: z.infer<typeof previewRequestSchema>,
): Promise<SidedOutcome> {
  const imported = importSelected(file);
  if (!imported.ok) {
    const { refusal } = imported;
    if (refusal.reason !== 'pgn.noGameSelected') return refused(refusal);
    const body = withTarget(unselectedPreview(refusal, file.side), null);
    return { ok: true, preview: { ...body, suggestedSide: null } };
  }
  const body = await previewBody(account, file.into, imported.value);
  if (!body.ok) return body;
  const suggestedSide = sideToSuggest(file.text, file.side, imported.value);
  return { ok: true, preview: { ...body.preview, suggestedSide } };
}

/** The preview of `imported` as a new repertoire, or merged `into` one. */
async function previewBody(
  account: Account,
  into: string | undefined,
  imported: ImportedRepertoire,
): Promise<BodyOutcome> {
  if (into === undefined) return previewNew(account, imported);
  const merge = await mergeIntoOwn(account, into, imported);
  if (!merge.ok) return merge;
  const { loaded, merged } = merge;
  return {
    ok: true,
    preview: mergedPreview(loaded, imported, merged),
  };
}

/**
 * Adds `imported` to an existing repertoire. editRepertoire decides and
 * saves it under the row lock: not found, then stale (changed since the
 * preview), then the merge's refusal (the other side, or nothing to add,
 * R-115), then the R-162 move limit; nothing is written on any refusal.
 */
async function importInto(
  account: Account,
  target: ExistingTarget,
  imported: ImportedRepertoire,
  now: Date,
): Promise<ConfirmOutcome> {
  const edited = await editRepertoire(getDb(), {
    id: target.id,
    viewer: account,
    expectedVersion: target.version,
    change: { kind: 'import', imported },
    now,
  });
  if (!edited.ok) return refused(edited.refusal);
  return {
    ok: true,
    id: target.id,
    variationId: edited.value.firstVariationId,
  };
}

/**
 * Imports the upload for good: a new repertoire with the given name, or the
 * games added to an existing one. The text is imported again here, and
 * the R-162 limits are decided again where it is saved.
 */
export async function confirmImport(
  account: Account,
  input: unknown,
  now: Date,
): Promise<ConfirmOutcome> {
  const limited = await withinRateLimit(account, CONFIRMS, now);
  if (limited !== null) return limited;
  const request = confirmRequestSchema.safeParse(input);
  if (!request.success) return requestRefused(request.error);
  const imported = importFile(request.data);
  if (!imported.ok) return imported;
  const { side, target } = request.data;
  if (target.kind === 'existing') {
    return importInto(account, target, imported.value, now);
  }
  const created = await createRepertoire(getDb(), {
    ownerId: account.id,
    side,
    name: target.name,
    graph: imported.value.graph,
    now,
  });
  if (!created.ok) return refused(created.refusal);
  return {
    ok: true,
    id: created.value,
    variationId: imported.value.graph.variations[0]?.id ?? null,
  };
}
