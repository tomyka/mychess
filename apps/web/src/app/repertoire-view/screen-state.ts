// The repertoire page's client state as one pure reducer: where the board
// is (chapter and path), the mode, and the outcome of the last save.
import {
  chapterChildren,
  chapterOf,
  moveKey,
  type MarkColor,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';

export interface ScreenMessage {
  /** A catalogue key. */
  readonly key: string;
  readonly tone: 'success' | 'error' | 'info';
  readonly values?: Readonly<Record<string, string | number>>;
}

/** What the status line says while a save takes long (docs/design, Saving). */
export const SAVING = 'repertoires.builder.saving';

/** What the panel shows: the chapter list, or one chapter (R-275). */
export type ScreenView = 'list' | 'chapter';

export interface ScreenState {
  readonly graph: RepertoireGraph;
  readonly version: number;
  readonly chapterId: string | null;
  /**
   * The chapter list, or the chapter `chapterId` names with its moves
   * (R-275). Not `chapterId: null`: that is a repertoire without chapters,
   * always in the chapter view, where the first move starts one (R-111).
   */
  readonly view: ScreenView;
  /** The moves from the chapter's root to the shown position. */
  readonly path: readonly RepertoireMove[];
  readonly mode: 'browse' | 'build';
  readonly drawMode: boolean;
  readonly drawColor: MarkColor;
  /** Draw mode's first tapped square, waiting for the second. */
  readonly drawFrom: string | null;
  readonly saving: boolean;
  /** The repertoire changed elsewhere; edits wait for a reload. */
  readonly stale: boolean;
  readonly message: ScreenMessage | null;
  /** Bumped to put the board's pieces back. */
  readonly revision: number;
}

/** Saving, or the repertoire changed elsewhere: no edit now. */
export const editsBlocked = (
  state: Pick<ScreenState, 'saving' | 'stale'>,
): boolean => state.saving || state.stale;

type NavigationAction =
  | { readonly type: 'chapter'; readonly chapterId: string }
  /** "All chapters": back to the list. */
  | { readonly type: 'chapters' }
  | { readonly type: 'goto'; readonly path: readonly RepertoireMove[] }
  | { readonly type: 'back' }
  | { readonly type: 'forward' };

type BuilderAction =
  | { readonly type: 'mode'; readonly mode: 'browse' | 'build' }
  | { readonly type: 'draw'; readonly on: boolean }
  | { readonly type: 'drawColor'; readonly color: MarkColor }
  | { readonly type: 'drawFrom'; readonly square: string | null };

type SaveAction =
  | { readonly type: 'saving' }
  | {
      readonly type: 'saved';
      readonly graph: RepertoireGraph;
      readonly version: number;
      readonly path?: readonly RepertoireMove[];
      /** The chapter to show; null when the last chapter went. */
      readonly chapterId?: string | null;
      /** What to say; the status line clears without one. */
      readonly message?: ScreenMessage;
    }
  | {
      readonly type: 'refused';
      readonly reason: string;
      readonly values?: Readonly<Record<string, string | number>>;
    }
  | { readonly type: 'say'; readonly message: ScreenMessage | null }
  /** A field's save was refused; the field says so itself. */
  | { readonly type: 'settled' }
  | { readonly type: 'reset' };

export type ScreenAction = NavigationAction | BuilderAction | SaveAction;

/** The longest start of `path` still in the chapter, with today's move objects. */
export function keepPath(
  graph: RepertoireGraph,
  chapterId: string | null,
  path: readonly RepertoireMove[],
): RepertoireMove[] {
  if (chapterId === null) return [];
  const held = new Map(
    graph.moves
      .filter((m) => m.chapters.includes(chapterId))
      .map((m) => [moveKey(m.from, m.san), m]),
  );
  const kept: RepertoireMove[] = [];
  for (const move of path) {
    const now = held.get(moveKey(move.from, move.san));
    if (now === undefined) break;
    kept.push(now);
  }
  return kept;
}

/** The position the screen shows: after the path, or the chapter's root. */
export function currentKey(
  state: Pick<ScreenState, 'graph' | 'chapterId' | 'path'>,
): string | null {
  const last = state.path.at(-1);
  if (last !== undefined) return last.to;
  if (state.chapterId === null) return null;
  return chapterOf(state.graph, state.chapterId)?.rootKey ?? null;
}

/**
 * The page as it opens: the chapter asked for (a link from an import) in
 * the chapter view, else the chapter list with the first chapter on the
 * board, at its root (R-275); builder mode without a chapter (R-111).
 */
export function initialState(
  graph: RepertoireGraph,
  version: number,
  chapterId: string | null = null,
): ScreenState {
  const named = graph.chapters.find((c) => c.id === chapterId);
  const opened = named ?? graph.chapters[0];
  return {
    graph,
    version,
    chapterId: opened?.id ?? null,
    view: named === undefined && opened !== undefined ? 'list' : 'chapter',
    path: [],
    mode: opened === undefined ? 'build' : 'browse',
    drawMode: false,
    drawColor: 'G',
    drawFrom: null,
    saving: false,
    stale: false,
    message: null,
    revision: 0,
  };
}

/** One step along the main line (R-79: the first move added), if there is one. */
function forward(state: ScreenState): ScreenState {
  const key = currentKey(state);
  if (key === null || state.chapterId === null) return state;
  const [next] = chapterChildren(state.graph)(state.chapterId)(key);
  return next === undefined ? state : { ...state, path: [...state.path, next] };
}

/** Draw mode forgets its first square on every step, and ends at a root. */
function stepped(state: ScreenState): ScreenState {
  const drawMode = state.drawMode && state.path.length > 0;
  return { ...state, drawMode, drawFrom: null };
}

function navigate(state: ScreenState, action: NavigationAction): ScreenState {
  return stepped(moved(state, action));
}

function moved(state: ScreenState, action: NavigationAction): ScreenState {
  switch (action.type) {
    case 'chapter':
      return {
        ...state,
        chapterId: action.chapterId,
        view: 'chapter',
        path: [],
      };
    case 'chapters':
      return { ...state, view: 'list', path: [] };
    case 'goto':
      return { ...state, path: action.path };
    case 'back':
      return state.path.length === 0
        ? state
        : { ...state, path: state.path.slice(0, -1) };
    case 'forward':
      return forward(state);
  }
}

function builder(state: ScreenState, action: BuilderAction): ScreenState {
  switch (action.type) {
    case 'mode': {
      // A message about the other mode ("switch to builder to add it") no
      // longer fits; the stale message stays until the page reloads.
      const message = state.stale ? state.message : null;
      return action.mode === 'build'
        ? { ...state, mode: action.mode, message }
        : {
            ...state,
            mode: action.mode,
            message,
            drawMode: false,
            drawFrom: null,
          };
    }
    case 'draw':
      return { ...state, drawMode: action.on, drawFrom: null };
    case 'drawColor':
      return { ...state, drawColor: action.color };
    case 'drawFrom':
      return { ...state, drawFrom: action.square };
  }
}

/**
 * The view after a save: a chapter the save created opens (Add chapter,
 * or the first move of a repertoire without chapters), none left is the
 * chapter view (R-111), else it stays.
 */
function viewAfterSave(
  state: ScreenState,
  graph: RepertoireGraph,
  chapterId: string | null,
): ScreenView {
  if (graph.chapters.length === 0) return 'chapter';
  const created =
    chapterId !== null && chapterOf(state.graph, chapterId) === undefined;
  return created ? 'chapter' : state.view;
}

function saved(
  state: ScreenState,
  action: Extract<SaveAction, { type: 'saved' }>,
): ScreenState {
  const chapterId =
    action.chapterId === undefined ? state.chapterId : action.chapterId;
  return stepped({
    ...state,
    graph: action.graph,
    version: action.version,
    chapterId,
    view: viewAfterSave(state, action.graph, chapterId),
    path: keepPath(action.graph, chapterId, action.path ?? state.path),
    saving: false,
    message: action.message ?? null,
  });
}

function refused(
  state: ScreenState,
  { reason, values }: Extract<SaveAction, { type: 'refused' }>,
): ScreenState {
  const message: ScreenMessage =
    values === undefined
      ? { key: reason, tone: 'error' }
      : { key: reason, tone: 'error', values };
  return {
    ...state,
    saving: false,
    stale: state.stale || reason === 'repertoire.stale',
    message,
  };
}

function save(state: ScreenState, action: SaveAction): ScreenState {
  switch (action.type) {
    case 'saving':
      return { ...state, saving: true };
    case 'saved':
      return saved(state, action);
    case 'refused':
      return refused(state, action);
    case 'say':
      return { ...state, message: action.message };
    case 'settled':
      return {
        ...state,
        saving: false,
        message: state.message?.key === SAVING ? null : state.message,
      };
    case 'reset':
      return { ...state, revision: state.revision + 1 };
  }
}

const NAVIGATION: ReadonlySet<string> = new Set([
  'chapter',
  'chapters',
  'goto',
  'back',
  'forward',
]);
const BUILDER: ReadonlySet<string> = new Set([
  'mode',
  'draw',
  'drawColor',
  'drawFrom',
]);

const isNavigation = (action: ScreenAction): action is NavigationAction =>
  NAVIGATION.has(action.type);
const isBuilder = (action: ScreenAction): action is BuilderAction =>
  BUILDER.has(action.type);

export function screenReducer(
  state: ScreenState,
  action: ScreenAction,
): ScreenState {
  if (isNavigation(action)) return navigate(state, action);
  if (isBuilder(action)) return builder(state, action);
  return save(state, action);
}
