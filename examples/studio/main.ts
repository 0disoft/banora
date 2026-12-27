import { createUiMessages, createBoardLabels, formatUiFailure } from '@0disoft/banora/locale';
import type { BanoraLocale } from '@0disoft/banora/locale';
import {
  getUiLocale,
  studioTitle,
  statusText,
  setUiLocale,
  localizeUi,
  setUiText,
  setUiFailure,
  subscribeUiLanguage,
  translateUi,
} from '../ui-language.js';
import {
  mountBoard,
  mountComparison,
  mountPlaybackControls,
  variationCandidates,
  getMoveAssessment,
} from '@0disoft/banora';
import type {
  BoardRotation,
  CommandResult,
  ComparisonView,
  ControllerState,
  MarkerKind,
  Point,
  RecordLocator,
  RecordCheckpoint,
  RecordCheckpointPreview,
  SgfRecord,
  StoneTextures,
  TouchOptions,
} from '@0disoft/banora';
import sample from '../fixtures/study.sgf?raw';
import { mountSharing } from '../sharing-controls.js';
import { mountTextureControls } from '../texture-controls.js';
import { mountScoringControls } from '../scoring-controls.js';
import { mountBoardMenu } from './board-menu.js';
import { recordedMoveAt } from './recorded-move.js';
import { recordParent } from './record-parent.js';
import { mountRecoveryControls } from './recovery-controls.js';
import { safeDraftFilename } from './draft-store.js';
import { defaultPreferences, PreferenceStore } from './preferences.js';
import { applyPreferenceInputs, mountPreferenceControls } from './preference-controls.js';
import { mountSearchControls } from './search-controls.js';
import { mountGameReview } from './game-review.js';
import { mountStudyProject } from './study-project-controls.js';
import { mountCourseControls } from './course-controls.js';
import { StudioKataGoConnection } from './katago-connection.js';
import { mountGameInfoControls } from './game-info-controls.js';
import { mountPuzzleAuthorControls } from './puzzle-author-controls.js';
import { StudioDiagnostics } from './diagnostics.js';
import { mountSupportControls } from './support-controls.js';
import { describeDiagnosticFailure } from '@0disoft/banora/diagnostics';
import type { DiagnosticOperation } from '@0disoft/banora/diagnostics';
import { arrangeStudio } from './layout.js';
import { applyStudioIcons } from './icons.js';
import { createStudioTextures } from './skin.js';
import { StudioWorkspace } from './workspace.js';
import type { StudioTabTask } from './workspace.js';
import { mountWorkspaceTabs } from './workspace-tabs.js';
import { mountPlacementSound } from './placement-sound.js';
import { mountBoardSizing } from './board-sizing.js';
import { mountFullscreen } from './fullscreen.js';
import { mountStatusNotice } from './status-notice.js';
import { mountVariationMenu } from './variation-menu.js';
import { applySetupPoint } from './setup-editing.js';
import { createVariationTree } from './variation-tree.js';
import './atelier.css';
import './icons.css';
import './board-menu.css';
import './fonts.css';

arrangeStudio();
applyStudioIcons();

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let preferenceStorage: Storage | undefined;
try {
  preferenceStorage = localStorage;
} catch {
  /* Session settings work even when storage access is denied. */
}
const preferences = new PreferenceStore(preferenceStorage, defaultPreferences(navigator.language));
applyPreferenceInputs(preferences);
const boardSize = find<HTMLSelectElement>('board-size');
find('board').dataset.displaySize = boardSize.value;
boardSize.addEventListener('change', () => {
  find('board').dataset.displaySize = boardSize.value;
});
const language = find<HTMLSelectElement>('language');
const requestedLanguage = preferences.get('locale');
let failedLanguage = false;
try {
  await setUiLocale(requestedLanguage);
} catch {
  failedLanguage = true;
  await setUiLocale('en');
}
const initialLanguage = getUiLocale();
language.value = initialLanguage;
const disposeStaticLanguage = localizeUi(document.documentElement);
let ui = createUiMessages({ locale: initialLanguage });
document.documentElement.lang = initialLanguage;
const workspace = new StudioWorkspace();
const localKataGo = new StudioKataGoConnection();
const controller = workspace.controller;
const diagnostics = new StudioDiagnostics();
const comment = find<HTMLTextAreaElement>('comment');
const tool = find<HTMLSelectElement>('tool');
const penOption = document.createElement('option');
penOption.value = 'pen';
setUiText(penOption, 'Freehand ink');
tool.append(penOption);
for (const [value, label] of [
  ['good-move', 'Good move'],
  ['bad-move', 'Bad move'],
]) {
  const option = document.createElement('option');
  option.value = value!;
  setUiText(option, label!);
  tool.append(option);
}
const statusNotice = mountStatusNotice(find('status'));
const showStatus = statusNotice.show;
const disposeFullscreen = mountFullscreen(find<HTMLButtonElement>('fullscreen'), () => {
  showStatus('Fullscreen unavailable');
});
const dialog = find<HTMLDialogElement>('unsaved');
const file = find<HTMLInputElement>('file');
const games = find<HTMLSelectElement>('games');
let disposed = false;
let fileImport: StudioTabTask | undefined;
const BACKGROUND_IMPORT_BYTES = 128 * 1024;
const importProgress = find('import-progress');
const navigationProgress = find('navigation-progress');
let navigation: StudioTabTask | undefined;
find('navigation-cancel').addEventListener('click', () => navigation?.cancel());
async function navigate(id: string) {
  const task = workspace.beginTask('navigate');
  navigation = task;
  const clear = () => {
    if (navigation !== task) return;
    navigation = undefined;
    navigationProgress.hidden = true;
  };
  task.signal.addEventListener('abort', clear, { once: true });
  navigationProgress.hidden = false;
  try {
    const result = await task.target.board.controller.goToAsync(id, { signal: task.signal });
    if (task.current() && (result.ok || result.reason !== 'stale-preview'))
      report(result, 'navigate');
  } catch {
    if (task.current()) report({ ok: false, reason: 'node-not-found' }, 'navigate');
  } finally {
    task.signal.removeEventListener('abort', clear);
    task.finish();
    clear();
  }
}
const variationTree = createVariationTree(
  find('tree'),
  find('tree-note'),
  (id) => void navigate(id),
);
let connectionStart: { point: Point; node: string } | undefined;
let comparison: ComparisonView | undefined;
let stoneTextures: StoneTextures | null = createStudioTextures();
find('board').dataset.theme = preferences.get('theme');

function report(
  result: CommandResult,
  operation: DiagnosticOperation = 'edit',
  record = true,
): void {
  const id = record
    ? diagnostics.record(
        result.ok
          ? { operation, status: 'success' }
          : {
              operation,
              status: 'failure',
              failure: describeDiagnosticFailure('controller', result.reason),
            },
      )
    : undefined;
  if (!result.ok)
    showStatus(
      () =>
        (result.diagnostics
          ?.map((item) => formatUiFailure(`sgf-${item.code}`, { locale: getUiLocale() }))
          .join('; ') ?? formatUiFailure(result.reason, { locale: getUiLocale() })) +
        (id ? ` (${id})` : ''),
    );
}
const view = mountBoard(find('board'), {
  controller,
  labels: createBoardLabels({ locale: getUiLocale() }),
  theme: preferences.get('theme'),
  stoneTextures,
  moveNumbers: preferences.get('moveNumbers'),
  variationHints: true,
  transform: { rotation: preferences.get('rotation'), flipX: preferences.get('flipX') },
  touch: { mode: preferences.get('touchMode'), magnifier: preferences.get('touchMagnifier') },
  placementAnimation: preferences.get('animation')
    ? { durationMs: preferences.get('animationDuration') }
    : false,
  onPoint(point) {
    const mode = tool.value;
    const state = controller.getState();
    if (mode === 'good-move' || mode === 'bad-move' || mode === 'erase') {
      const target = recordedMoveAt(state, point);
      if (mode !== 'erase') {
        if (target)
          report(controller.setMoveAssessment(mode === 'good-move' ? 'good' : 'bad', target.id));
        else showStatus('Choose a recorded move');
        return;
      }
      if (target && getMoveAssessment(target)) {
        report(controller.setMoveAssessment(null, target.id));
        return;
      }
    }
    if (mode === 'play') {
      const candidate = variationCandidates(controller.getState()).find(
        (entry) => entry.point.x === point.x && entry.point.y === point.y,
      );
      report(candidate ? controller.goTo(candidate.node.id) : controller.play(point));
    } else if (mode === 'setup-black' || mode === 'setup-white' || mode === 'setup-empty') {
      const color = mode === 'setup-empty' ? null : mode === 'setup-black' ? 'black' : 'white';
      const action = applySetupPoint(controller, point, color);
      if (action) report(action.result, action.operation);
    } else if (mode === 'line' || mode === 'arrow') {
      const state = controller.getState();
      if (!connectionStart || connectionStart.node !== state.node.id) {
        connectionStart = { point, node: state.node.id };
        showStatus(`Choose the second point for this ${mode}. Escape cancels.`);
      } else {
        const start = connectionStart.point;
        connectionStart = undefined;
        const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
        const existing = state.connections.some(
          (connection) =>
            connection.kind === mode &&
            ((same(connection.from, start) && same(connection.to, point)) ||
              (mode === 'line' && same(connection.to, start) && same(connection.from, point))),
        );
        const result = controller.setConnection(start, point, mode, !existing);
        if (result.ok)
          showStatus(
            `${mode === 'arrow' ? 'Arrow' : 'Line'} ${existing ? 'removed' : 'added'}. Choose two points to draw another.`,
          );
        else report(result);
      }
    } else {
      const existing = controller
        .getState()
        .markers.find((marker) => marker.point.x === point.x && marker.point.y === point.y);
      const kind = mode === 'erase' || existing?.kind === mode ? null : (mode as MarkerKind);
      report(controller.setMarker(point, kind, find<HTMLInputElement>('label-text').value || 'A'));
    }
  },
});

const playbackControls = mountPlaybackControls(find('playback'), {
  controller,
  scope: document.body,
  locale: getUiLocale(),
  onAction: report,
  intervalMs: preferences.get('playbackInterval'),
});
const disposePlaybackPreference = playbackControls.playback.subscribe((state) => {
  if (state.intervalMs !== preferences.get('playbackInterval'))
    preferences.set('playbackInterval', state.intervalMs);
});
const placementSound = mountPlacementSound(
  find<HTMLButtonElement>('sound'),
  controller,
  preferences,
);
find('playback').querySelector('.banora-record-playback')!.append(find('sound'));

const renderState = (state: ControllerState) => {
  if (connectionStart?.node !== state.node.id) connectionStart = undefined;
  const root = state.record.games[state.gameIndex]!;
  const title = root.properties.GN?.[0];
  if (title) {
    delete find('game-name').dataset.uiText;
    find('game-name').textContent = title;
  } else
    setUiText(
      find('game-name'),
      workspace.active.filename.replace(/\.sgf$/i, '').replace(/^board-(\d+)$/, 'Board $1'),
    );
  for (const [color, name, fallback] of [
    ['black', root.properties.PB?.[0], ui.black],
    ['white', root.properties.PW?.[0], ui.white],
  ] as const) {
    const player = find(color + '-name');
    player.textContent = name?.trim() ? name : fallback;
    player.parentElement!.classList.toggle('anonymous', !name?.trim());
    player.parentElement!.classList.toggle('to-play', state.position.toPlay === color);
  }
  setUiText(
    find('board-info'),
    `${state.position.width} × ${state.position.height} / ${root.properties.KM?.[0] ?? translateUi('not specified')}`,
  );
  setUiText(find('turn'), `${state.position.toPlay === 'black' ? '● Black' : '○ White'} to play`);
  find('captures').textContent = statusText('captures', {
    black: String(state.position.captures.black),
    white: String(state.position.captures.white),
  });
  find('move').textContent = statusText('move', { number: String(state.position.moveNumber) });
  setUiText(find('dirty'), state.dirty ? 'Unsaved changes' : 'No changes');
  find('dirty').classList.toggle('changed', state.dirty);
  find<HTMLButtonElement>('undo').disabled = !state.canUndo;
  find<HTMLButtonElement>('redo').disabled = !state.canRedo;
  find<HTMLButtonElement>('clear-ink').disabled = state.strokes.length === 0;
  setUiText(
    find('ink-count'),
    `${state.strokes.length} stroke${state.strokes.length === 1 ? '' : 's'} on this node`,
  );
  find<HTMLButtonElement>('previous').disabled = state.path.length <= 1;
  find<HTMLButtonElement>('first').disabled = state.path.length <= 1;
  find<HTMLButtonElement>('next').disabled = state.node.children.length === 0;
  find<HTMLButtonElement>('last').disabled = state.node.children.length === 0;
  find<HTMLButtonElement>('remove-branch').disabled = state.path.length <= 1;
  const parent = state.path.length > 1 ? recordParent(state) : undefined;
  find<HTMLButtonElement>('promote-branch').disabled =
    !parent || parent.children[0]?.id === state.node.id;
  find<HTMLSelectElement>('next-player').value = state.position.toPlay;
  const text = state.node.properties.C?.[0] ?? '';
  if (comment.value !== text) comment.value = text;
  if (
    games.options.length !== state.record.games.length ||
    games.dataset.record !==
      state.record.games.map((root) => root.id + (root.properties.GN?.[0] ?? '')).join('|')
  ) {
    games.replaceChildren(
      ...state.record.games.map((root, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        const authoredName = root.properties.GN?.[0];
        if (authoredName === undefined)
          option.textContent = statusText('game', { number: String(index + 1) });
        else option.textContent = authoredName;
        return option;
      }),
    );
    games.dataset.record = state.record.games
      .map((root) => root.id + (root.properties.GN?.[0] ?? ''))
      .join('|');
  }
  games.value = String(state.gameIndex);
  variationTree.render(state, ui);
};
const unsubscribe = controller.subscribe(renderState);

function exportRecord(task: StudioTabTask): boolean {
  if (!task.current()) return false;
  const { controller: source, filename } = task.target.board;
  const complete = diagnostics.begin('export');
  const ticket = source.prepareExport();
  let url: string | undefined;
  try {
    url = URL.createObjectURL(
      new Blob([ticket.text], { type: 'application/x-go-sgf;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    // A second modal (recovery) may remain open after replacement approval.
    // Keep the download action inside the active modal's non-inert subtree.
    (document.querySelector<HTMLDialogElement>('dialog:modal') ?? document.body).append(link);
    link.click();
    link.remove();
    report(source.acknowledgeExport(ticket.id), 'export', false);
    if (task.current()) showStatus('SGF download started.');
    complete({ status: 'success' });
    return true;
  } catch {
    source.cancelExport(ticket.id);
    complete({ status: 'failure', failure: describeDiagnosticFailure('io', 'write') });
    if (task.current()) showStatus(() => formatUiFailure('io-write', { locale: getUiLocale() }));
    return false;
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url!), 30_000);
  }
}
async function mayReplace(task: StudioTabTask): Promise<SgfRecord | null> {
  if (dialog.open || !task.current()) return null;
  const { signal, target } = task;
  const source = target.board.controller;
  const { record, dirty } = source.getState();
  if (!dirty) return record;
  const invokingControl = document.activeElement as HTMLElement | null;
  return new Promise((resolve) => {
    dialog.returnValue = 'cancel';
    const cleanup = () => {
      dialog.removeEventListener('close', closed);
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      cleanup();
      if (dialog.open) dialog.close('cancel');
      resolve(null);
    };
    const closed = () => {
      if (dialog.open) return;
      cleanup();
      if (!task.current()) {
        resolve(null);
        return;
      }
      const focused = document.activeElement;
      // Native close is queued: a user may already have focused their next control.
      if (
        !disposed &&
        invokingControl &&
        (!focused ||
          focused === document.body ||
          dialog.contains(focused) ||
          !focused.checkVisibility())
      )
        (invokingControl.checkVisibility() ? invokingControl : find('app-menu')).focus({
          preventScroll: true,
        });
      // Escape can finish dismissing the parent popover after the modal closes.
      // Recover only an abandoned body focus, without overriding a new user target.
      requestAnimationFrame(() => {
        if (
          workspace.isCurrentTab(target) &&
          document.activeElement === document.body &&
          !document.querySelector('dialog:modal')
        )
          (invokingControl?.checkVisibility() ? invokingControl : find('app-menu')).focus({
            preventScroll: true,
          });
      });
      const allowed =
        task.current() &&
        (dialog.returnValue === 'discard' ||
          (dialog.returnValue === 'export' &&
            exportRecord(task) &&
            task.current() &&
            !source.getState().dirty));
      resolve(allowed ? record : null);
    };
    dialog.addEventListener('close', closed);
    signal.addEventListener('abort', cancel, { once: true });
    dialog.showModal();
  });
}
async function openRecord(
  input: string | Uint8Array,
  name: string,
  options: {
    locator?: RecordLocator;
    signal?: AbortSignal;
    feedback?: (opened: boolean) => void;
  } = {},
): Promise<void> {
  const { locator, signal, feedback } = options;
  if (disposed || signal?.aborted) return;
  const task = workspace.beginTask('replace');
  signal?.addEventListener('abort', task.cancel, { once: true });
  try {
    await importRecord(input, name, task, diagnostics.begin('import'), { locator, feedback });
  } finally {
    signal?.removeEventListener('abort', task.cancel);
    task.finish();
  }
}
async function importRecord(
  input: string | Uint8Array,
  name: string,
  task: StudioTabTask,
  complete: ReturnType<StudioDiagnostics['begin']>,
  options: { locator?: RecordLocator; background?: boolean; feedback?: (opened: boolean) => void },
): Promise<void> {
  const { target, signal } = task;
  const { locator, feedback } = options;
  let finished = false;
  try {
    if (!task.current()) return;
    const source = target.board.controller;
    const prepared =
      options.background && typeof input !== 'string'
        ? await source.prepareImportAsync(input, { locator, signal })
        : source.prepareImport(input, { locator });
    if (!task.current()) return;
    if (!prepared.ok) {
      complete({
        status: 'failure',
        failure: describeDiagnosticFailure('sgf', prepared.diagnostics?.[0]?.code),
      });
      finished = true;
      showStatus(
        () =>
          prepared.diagnostics
            ?.map((item) => formatUiFailure(`sgf-${item.code}`, { locale: getUiLocale() }))
            .join('; ') || formatUiFailure(prepared.reason, { locale: getUiLocale() }),
      );
      feedback?.(false);
      return;
    }
    const approved = await mayReplace(task);
    if (!task.current()) return;
    if (!approved) {
      feedback?.(false);
      return;
    }
    recoveryControls.beforeReplace();
    const result = workspace.replaceRecord(
      task,
      approved,
      safeDraftFilename(name),
      (source) => source.applyImport(prepared.preview, { discardChanges: true }),
      () => {
        const filename = target.board.filename;
        showStatus(() => statusText('opened', { name: filename }));
        feedback?.(true);
      },
    );
    if (!result.ok) {
      complete({
        status: 'failure',
        failure: describeDiagnosticFailure('controller', result.reason),
      });
      finished = true;
      report(result, 'import', false);
      if (workspace.isCurrentTab(target)) feedback?.(false);
      return;
    }
    complete({ status: 'success' });
    finished = true;
  } catch (error) {
    if (!task.current()) return;
    if (options.background === undefined && !feedback) throw error;
    complete({ status: 'failure', failure: describeDiagnosticFailure('io', 'read') });
    finished = true;
    showStatus(() => formatUiFailure('io-read', { locale: getUiLocale() }));
    feedback?.(false);
  } finally {
    if (!finished) complete({ status: 'cancelled' });
  }
}
async function openFile(selected?: File): Promise<void> {
  if (!selected || disposed) return;
  const complete = diagnostics.begin('import');
  const task = workspace.beginTask('replace');
  if (selected.size > 5 * 1024 * 1024) {
    task.finish();
    complete({ status: 'failure', failure: describeDiagnosticFailure('sgf', 'limit') });
    showStatus('SGF file exceeds the 5 MiB input limit.');
    return;
  }
  fileImport = task;
  const clearProgress = () => {
    if (fileImport !== task) return;
    fileImport = undefined;
    importProgress.hidden = true;
  };
  task.signal.addEventListener('abort', clearProgress, { once: true });
  const background = selected.size >= BACKGROUND_IMPORT_BYTES && typeof Worker !== 'undefined';
  importProgress.hidden = !background;
  try {
    const bytes = new Uint8Array(await selected.arrayBuffer());
    await importRecord(bytes, selected.name, task, complete, { background });
  } catch {
    complete(
      task.current()
        ? { status: 'failure', failure: describeDiagnosticFailure('io', 'read') }
        : { status: 'cancelled' },
    );
    if (task.current()) showStatus(() => formatUiFailure('io-read', { locale: getUiLocale() }));
  } finally {
    task.finish();
    task.signal.removeEventListener('abort', clearProgress);
    clearProgress();
  }
}
/** Adopt independently validated recovery or study data only after board approval. */
async function openCheckpoint(
  input: RecordCheckpoint | RecordCheckpointPreview,
  name: string,
  task: StudioTabTask,
  restored: () => void,
  message = 'Draft restored.',
  beforeAdopt?: () => void,
): Promise<void> {
  if (disposed || !task.current()) return;
  const complete = diagnostics.begin('restore');
  let finished = false;
  try {
    const approved = await mayReplace(task);
    if (!approved || !task.current()) return;
    beforeAdopt?.();
    recoveryControls.beforeReplace();
    const result = workspace.replaceRecord(
      task,
      approved,
      safeDraftFilename(name),
      (source) =>
        'checkpoint' in input
          ? source.applyCheckpoint(input, { discardChanges: true })
          : source.loadCheckpoint(input, { discardChanges: true }),
      () => {
        showStatus(message);
        restored();
      },
    );
    if (!result.ok) {
      complete({
        status: 'failure',
        failure: describeDiagnosticFailure('controller', result.reason),
      });
      finished = true;
      report(result, 'restore', false);
      return;
    }
    complete({ status: 'success' });
    finished = true;
  } finally {
    if (!finished) complete({ status: 'cancelled' });
  }
}
find('open').addEventListener('click', () => file.click());
find('import-cancel').addEventListener('click', () => {
  fileImport?.cancel();
  showStatus('Opening cancelled. Current record retained.');
});
file.addEventListener('change', () => {
  void openFile(file.files?.[0]);
  file.value = '';
});
find('sample').addEventListener('click', () => {
  void openRecord(sample, 'opening-study.sgf');
});
const disposeWorkspaceTabs = mountWorkspaceTabs(workspace, {
  canAct: () => !disposed && !document.querySelector('dialog:modal'),
  close: async (id) => {
    if (id !== workspace.active.id && workspace.close(id)) return true;
    workspace.select(id);
    const task = workspace.beginTask('replace');
    try {
      const approved = await mayReplace(task);
      return !!approved && task.current() && workspace.close(id, true);
    } finally {
      task.finish();
    }
  },
});
const disposeBoardSizing = mountBoardSizing(find('board'), boardSize);
const disposeWorkspaceSwitch = workspace.beforeSwitch(() => {
  connectionStart = undefined;
  playbackControls.playback.pause();
  comparison?.dispose();
  comparison = undefined;
  find('comparison-panel').hidden = true;
  statusNotice.clear();
});
find('export').addEventListener('click', () => {
  const task = workspace.beginTask();
  try {
    exportRecord(task);
  } finally {
    task.finish();
  }
});
find('previous').addEventListener('click', () => report(controller.previous(), 'navigate'));
find('next').addEventListener('click', () => report(controller.next(), 'navigate'));
find('first').addEventListener('click', () =>
  report(
    controller.goTo(controller.getState().record.games[controller.getState().gameIndex]!.id),
    'navigate',
  ),
);
find('last').addEventListener('click', () => {
  let node = controller.getState().node;
  while (node.children[0]) node = node.children[0];
  void navigate(node.id);
});
find('pass').addEventListener('click', () => report(controller.play(null)));
find('undo').addEventListener('click', () =>
  placementSound.silently(() => report(controller.undo())),
);
find('redo').addEventListener('click', () =>
  placementSound.silently(() => report(controller.redo())),
);
find('promote-branch').addEventListener('click', () =>
  report(controller.reorderBranch(controller.getState().node.id, 0)),
);
find<HTMLSelectElement>('next-player').addEventListener('change', (event) =>
  report(controller.setSetup([], (event.target as HTMLSelectElement).value as 'black' | 'white')),
);
const removal = find<HTMLDialogElement>('remove-dialog');
let removalTarget: { id: string; state: ControllerState } | undefined;
function requestRemoval(id: string): void {
  const target = controller.inspectNode(id);
  if (!target || target.path.length <= 1 || removal.open) return;
  removalTarget = { id, state: controller.getState() };
  find('remove-target').textContent = variationTree.buttons.get(id)?.textContent ?? '';
  removal.returnValue = 'cancel';
  removal.showModal();
}
find('remove-branch').addEventListener('click', () =>
  requestRemoval(controller.getState().node.id),
);
const disposeVariationMenu = mountVariationMenu(find('tree'), controller, requestRemoval);
removal.addEventListener('close', () => {
  const state = controller.getState();
  if (
    removal.returnValue === 'remove' &&
    removalTarget?.state.record === state.record &&
    removalTarget.state.recordGeneration === state.recordGeneration &&
    removalTarget.state.gameIndex === state.gameIndex
  )
    report(controller.removeBranch(removalTarget.id));
  removalTarget = undefined;
  variationTree.buttons.get(controller.getState().node.id)?.focus({ preventScroll: true });
});
comment.addEventListener('focus', () => controller.beginEditGroup());
comment.addEventListener('input', () => report(controller.setComment(comment.value)));
comment.addEventListener('blur', () => controller.endEditGroup());
function updateInk() {
  view.update({
    variationHints: ['play', 'good-move', 'bad-move', 'erase'].includes(tool.value),
    drawing:
      tool.value === 'pen'
        ? {
            color: find<HTMLInputElement>('ink-color').value,
            width: Number(find<HTMLSelectElement>('ink-width').value),
          }
        : null,
  });
}
function updateToolHint() {
  tool.title = translateUi(
    tool.value === 'pen'
      ? 'Arrow keys move · Space adds an ink point · Enter finishes · Escape cancels'
      : 'Arrow keys move the board cursor · Enter places · Page Up / Down navigates',
  );
}
updateToolHint();
tool.addEventListener('change', () => {
  connectionStart = undefined;
  find('label-control').hidden = tool.value !== 'label';
  find('ink-control').hidden = tool.value !== 'pen';
  updateInk();
  updateToolHint();
});
find('ink-color').addEventListener('input', updateInk);
find('ink-width').addEventListener('change', updateInk);
find('clear-ink').addEventListener('click', () => report(controller.clearStrokes()));
function updateTouch() {
  view.update({
    touch: {
      mode: find<HTMLSelectElement>('touch-mode').value as TouchOptions['mode'],
      magnifier: find<HTMLInputElement>('touch-magnifier').checked,
    },
  });
}
find('touch-mode').addEventListener('change', updateTouch);
find('touch-magnifier').addEventListener('change', updateTouch);
function updateAnimation() {
  const enabled = find<HTMLInputElement>('animation').checked,
    duration = find<HTMLSelectElement>('animation-duration');
  duration.disabled = !enabled;
  view.update({ placementAnimation: enabled ? { durationMs: Number(duration.value) } : false });
}
find('animation').addEventListener('change', updateAnimation);
find('animation-duration').addEventListener('change', updateAnimation);
find<HTMLSelectElement>('animation-duration').disabled = !preferences.get('animation');
find<HTMLSelectElement>('theme').addEventListener('change', (event) => {
  const theme = (event.target as HTMLSelectElement).value as 'wood' | 'flat';
  find('board').dataset.theme = theme;
  view.update({ theme });
  comparison?.update({ board: { theme } });
});
find<HTMLInputElement>('numbers').addEventListener('change', (event) => {
  const moveNumbers = (event.target as HTMLInputElement).checked;
  view.update({ moveNumbers });
  comparison?.update({ board: { moveNumbers } });
});
const transformView = () => {
  const transform = {
    rotation: Number(find<HTMLSelectElement>('rotation').value) as BoardRotation,
    flipX: find<HTMLInputElement>('flip-x').checked,
  };
  view.update({ transform });
  comparison?.update({ board: { transform } });
};
find('rotation').addEventListener('change', transformView);
find('flip-x').addEventListener('change', transformView);
async function exportDiagram(format: 'svg' | 'png') {
  const task = workspace.beginTask();
  const { filename, controller: source } = task.target.board;
  const name = `${filename.replace(/\.sgf$/i, '')}-move-${source.getState().position.moveNumber}.${format}`;
  try {
    // CSS wood grain decorates the consumer only. Capture an opaque SDK surface
    // synchronously so standalone diagrams remain independent of Studio CSS.
    const board = find('board');
    board.dataset.exporting = '';
    let diagram: Blob | Promise<Blob>;
    try {
      diagram =
        format === 'svg'
          ? new Blob([view.exportSvg()], { type: 'image/svg+xml;charset=utf-8' })
          : view.exportPng();
    } finally {
      delete board.dataset.exporting;
    }
    const blob = await diagram;
    if (!task.current()) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    if (task.current()) showStatus('Diagram download started.');
  } catch {
    if (task.current()) showStatus(() => formatUiFailure('io-diagram', { locale: getUiLocale() }));
  } finally {
    task.finish();
  }
}
find('svg-export').addEventListener('click', () => {
  void exportDiagram('svg');
});
find('png-export').addEventListener('click', () => {
  void exportDiagram('png');
});
find('compare').addEventListener('click', () => {
  if (comparison) {
    comparison.dispose();
    comparison = undefined;
    find('comparison-panel').hidden = true;
    setUiText(find('compare'), 'Compare positions');
  } else {
    const state = controller.getState();
    find('comparison-panel').hidden = false;
    comparison = mountComparison(find('comparison-board'), {
      controller,
      locale: getUiLocale(),
      left: state.node.id,
      right: state.node.children[0]?.id ?? state.node.id,
      board: {
        theme: find<HTMLSelectElement>('theme').value as 'wood' | 'flat',
        moveNumbers: find<HTMLInputElement>('numbers').checked,
        stoneTextures,
        transform: {
          rotation: Number(find<HTMLSelectElement>('rotation').value) as BoardRotation,
          flipX: find<HTMLInputElement>('flip-x').checked,
        },
      },
    });
    setUiText(find('compare'), 'Close comparison');
  }
  find<HTMLButtonElement>('pin-left').disabled = find<HTMLButtonElement>('pin-right').disabled =
    !comparison;
});
find('pin-left').addEventListener('click', () =>
  comparison?.update({ left: controller.getState().node.id }),
);
find('pin-right').addEventListener('click', () =>
  comparison?.update({ right: controller.getState().node.id }),
);
games.addEventListener('change', () =>
  report(controller.goTo(controller.getState().record.games[Number(games.value)]!.id), 'navigate'),
);
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog:modal')) return;
  if (event.key === 'Escape' && connectionStart) {
    connectionStart = undefined;
    showStatus('Connection cancelled.');
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
    return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    placementSound.silently(() => report(event.shiftKey ? controller.redo() : controller.undo()));
  }
});
window.addEventListener('beforeunload', (event) => {
  if (workspace.dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
window.addEventListener('pagehide', (event) => {
  workspace.cancelTasks();
  playbackControls.playback.pause();
  if (!event.persisted) {
    disposed = true;
    placementSound.dispose();
    disposeFullscreen();
    statusNotice.dispose();
    disposeBoardSizing();
    disposeWorkspaceTabs();
    disposeWorkspaceSwitch();
    disposeVariationMenu();
    variationTree.dispose();
    variationTree.reset();
    recoveryControls.dispose();
    disposeSupport();
    diagnostics.dispose();
    disposeSearch();
    gameReview.dispose();
    studyProject.dispose();
    courseControls.dispose();
    localKataGo.disconnect();
    disposeGameInfo();
    puzzleAuthor.dispose();
    disposePreferences();
    disposePlaybackPreference();
    disposeLanguage();
    disposeStaticLanguage();
    disposeBoardMenu();
    disposeScoring();
    disposeTextures();
    disposeSharing();
    comparison?.dispose();
    playbackControls.dispose();
    view.dispose();
    unsubscribe();
    controller.dispose();
  }
});
let dragDepth = 0;
document.addEventListener('dragover', (event) => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
document.addEventListener('dragenter', (event) => {
  if (event.dataTransfer?.types.includes('Files')) {
    dragDepth++;
    document.body.classList.add('dragging');
  }
});
document.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    document.body.classList.remove('dragging');
  }
});
document.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  void openFile(event.dataTransfer?.files[0]);
});
const controlLanguage = { localizeUi, setUiText, setUiFailure };
const disposeTextures = mountTextureControls(find('texture-host'), {
  language: controlLanguage,
  initial: stoneTextures,
  onChange: (color, texture) => {
    const next = { ...stoneTextures, [color]: texture };
    view.update({ stoneTextures: next });
    comparison?.update({ board: { stoneTextures: next } });
    stoneTextures = next;
    refreshStonePreviews();
  },
});
const disposeSharing = mountSharing(find('sharing-host'), controller, {
  language: controlLanguage,
  replace: (shared, signal, feedback) =>
    openRecord(
      shared.sgf,
      shared.kind === 'position' ? 'shared-position.sgf' : 'shared-record.sgf',
      { locator: shared.locator, signal, feedback },
    ),
});
const disposeScoring = mountScoringControls(find('scoring-host'), controller, {
  allowResultSave: true,
  onAction: (result) => {
    report(result, 'scoring');
    if (result.ok) showStatus('Result saved.');
  },
});
const studyProject = mountStudyProject(
  find('study-panel'),
  workspace,
  openCheckpoint,
  (board, attachment) => gameReview.openAttached(board, attachment),
  () => recoveryControls.studyChanged(),
);
const courseControls = mountCourseControls(
  find('course-dialog'),
  () => studyProject.snapshot(workspace.active),
  () => preferences.get('autosave'),
);
const recoveryControls = mountRecoveryControls(find('drafts-host'), controller, {
  reviewBusy: () => gameReview.busy(),
  prepareReview: (board, progress, indices) => gameReview.prepareRevision(board, progress, indices),
  diagnostics,
  filename: () => workspace.active.filename,
  workspace,
  study: studyProject,
  replace: (input, name, task, restored, beforeAdopt) =>
    openCheckpoint(input, name, task, restored, undefined, beforeAdopt),
  autosave: preferences.get('autosave'),
  onAutosaveChange: (enabled) => {
    preferences.set('autosave', enabled);
    if (!enabled) gameReview.stopSaving();
    courseControls.autosaveChanged(enabled);
  },
});
const disposePreferences = mountPreferenceControls(find('preferences-host'), preferences, () => {
  // Apply the default interval before pause publishes its playback snapshot.
  playbackControls.playback.setInterval(preferences.get('playbackInterval'));
  playbackControls.playback.pause();
});
const disposeSearch = mountSearchControls(
  find('search-host'),
  workspace,
  localKataGo,
  openRecord,
  diagnostics,
);
const gameReview = mountGameReview(find('review-panel'), workspace, localKataGo, studyProject, {
  openRecord,
  autosave: () => preferences.get('autosave'),
  replace: openCheckpoint,
  author: (pv, queued) => puzzleAuthor.open(pv, queued),
});
const disposeGameInfo = mountGameInfoControls(document.querySelector('.metadata')!, controller);
const puzzleAuthor = mountPuzzleAuthorControls(
  document.querySelector('.control-reservoir')!,
  controller,
  studyProject.addPuzzle,
);
const disposeSupport = mountSupportControls(find('support-host'), diagnostics);
function refreshStonePreviews() {
  for (const color of ['black', 'white'] as const) {
    const tile = stoneTextures?.[color];
    const image = document.querySelector<HTMLImageElement>(`[data-stone-preview="${color}"]`);
    const legend = find('texture-host').querySelector<HTMLElement>(
      `[data-texture-control="${color}"] legend`,
    );
    if (!image || !legend) continue;
    if (tile) {
      image.src = tile.dataUrl;
      legend.style.setProperty('--stone', `url("${tile.dataUrl}")`);
    } else {
      image.removeAttribute('src');
      legend.style.removeProperty('--stone');
    }
  }
}
const disposeBoardMenu = mountBoardMenu();
refreshStonePreviews();

const disposeLanguage = subscribeUiLanguage(() => {
  const locale = getUiLocale();
  document.documentElement.lang = locale;
  document.title = studioTitle();
  ui = createUiMessages({ locale });
  variationTree.reset();
  games.dataset.record = '';
  view.update({ labels: createBoardLabels({ locale }) });
  playbackControls.update({ locale });
  comparison?.update({ locale });
  renderState(controller.getState());
  updateToolHint();
});
document.title = studioTitle();
function languageFailure() {
  language.value = getUiLocale();
  showStatus('Could not load language. Reload to retry.');
}
if (failedLanguage) languageFailure();
language.addEventListener('change', async () => {
  const next = language.value as BanoraLocale;
  try {
    if (await setUiLocale(next)) preferences.set('locale', next);
  } catch {
    languageFailure();
  }
});
