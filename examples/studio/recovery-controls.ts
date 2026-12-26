import './recovery.css';
import { showRevisionAnalysis } from './revision-analysis.js';
import { mountConflictChoices } from './merge-choices.js';
import { describeChange, comparisonPages } from './revision-changes.js';
import { appendChange, selectionChange, showMergeResult } from './merge-review.js';
import { DraftHistory, verifiedHistory } from './draft-history.js';
import { DocumentSession, MergeBaseError, DeltaBaseError } from '@0disoft/banora/automation';
import type { RecordController } from '@0disoft/banora/controller';
import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';
import { DraftAutosave } from './draft-session.js';
import { draftAutosavePort } from './draft-save-client.js';
import type { AutosaveStatus } from './draft-session.js';
import { DRAFT_BACKUP_BYTES, DraftError, DraftStore, safeDraftFilename } from './draft-store.js';
import type { DraftEntry, StudioDraft } from './draft-store.js';
import { translateUi, localizeUi, setUiText, getUiLocale } from '../ui-language.js';
import type { StudioDiagnostics } from './diagnostics.js';
import { describeDiagnosticFailure } from '@0disoft/banora/diagnostics';
import type { StudioTabTask, StudioWorkspace } from './workspace.js';
import { prepareDraftRestore } from './restore-input.js';
import { prepareStudyProjectAsync } from '@0disoft/banora/study-project';
import type { PreparedStudyProject } from '@0disoft/banora/study-project';
import type { RecordCheckpointPreview } from '@0disoft/banora/controller';
import type { StudioBoard } from './workspace.js';
import type { StudyDraftSnapshot } from './draft-store.js';
import { isDraftEntry } from './draft-store.js';

const statusText: Record<AutosaveStatus, string> = {
  idle: '',
  saving: 'Saving draft…',
  saved: 'Draft saved',
  historyFull: 'History full. Download the current board without history.',
  off: 'Autosave off',
  unavailable: 'Local storage unavailable. Download a backup.',
  blocked: 'Close other Studio tabs and retry.',
  quota: 'Storage full. Delete a draft or download a backup.',
  full: '20 drafts saved. Delete one to continue.',
  conflict: 'Draft changed. Refresh or retry.',
  invalid: 'Invalid backup. Current record kept.',
  timeout: 'Storage timed out. Retry or download a backup.',
  failed: 'Draft not saved. Retry or download a backup.',
};
export function mountRecoveryControls(
  host: HTMLElement,
  controller: RecordController,
  options: {
    diagnostics?: StudioDiagnostics;
    filename(): string;
    reviewBusy(): boolean;
    prepareReview(board: StudioBoard, progress: string, indices: number[]): () => void;
    replace(
      checkpoint: RecordCheckpoint | RecordCheckpointPreview,
      filename: string,
      task: StudioTabTask,
      restored: () => void,
      beforeAdopt?: () => void,
    ): Promise<void>;
    autosave: boolean;
    workspace: StudioWorkspace;
    study: {
      captureDraft(board: StudioBoard): StudyDraftSnapshot | undefined;
      restoreStudy(board: StudioBoard, prepared: PreparedStudyProject): void;
    };
    onAutosaveChange(enabled: boolean): void;
  },
) {
  const { workspace } = options;
  host.innerHTML = `<button class="button" id="drafts-open" type="button">Local drafts</button>
    <span id="draft-status" class="muted small" role="status" aria-live="off"></span>
    <dialog id="drafts-dialog" aria-labelledby="draft-title"><h2 id="draft-title">Local drafts</h2>
    <div class="draft-actions"><label class="checkbox"><input id="draft-autosave" type="checkbox" checked/><span>Autosave on this browser</span></label>
    <button id="draft-retry" class="button" type="button">Retry</button></div>
    <label class="checkbox"><input id="history-autosave" type="checkbox"/><span>Autosave revision history for this record</span></label>
    <label class="draft-selection"><span>Saved drafts</span><select id="draft-list"></select></label>
    <div class="draft-actions"><button id="draft-refresh" class="button" type="button">Refresh</button>
    <button id="draft-restore" class="button" type="button">Restore draft</button>
    <button id="draft-board-only" class="button" type="button" hidden>Restore without revision history</button>
    <button id="draft-backup" class="button" type="button"><span>Back up draft</span> v1</button>
    <button id="draft-delete" class="button" type="button">Delete draft</button><button id="draft-delete-cancel" class="button" type="button" hidden>Cancel</button></div>
    <div class="draft-actions backup-actions">
    <button id="document-save" class="button" type="button"><span>Download backup</span> v3</button>
    <button id="backup-save" class="button" type="button"><span>Download backup</span> v1</button>
    <button id="backup-open" class="button" type="button">Open backup</button><input id="backup-file" type="file" accept=".json,application/json" hidden/></div>
    <div class="draft-actions history-actions"><button id="history-preview" class="button" type="button"><span>Preview changes</span> v3</button>
    <output class="small" id="history-budget" aria-live="polite"></output>
    <button id="revision-capture" class="button" type="button" hidden>Save changes to history</button><button id="document-history" class="button" type="button">Revision history</button></div>
<section id="revision-panel" hidden>
<p class="small">Download a v3 backup to keep this history.</p>
<div class="revision-pair"><label class="draft-selection">A<select id="revision-from"></select></label>
<label class="draft-selection">B<select id="revision-to"></select></label></div>
<output id="revision-count" class="small" aria-live="polite"></output>
<button type="button" class="button" hidden id="revision-cancel">Cancel</button>
<button type="button" class="button" hidden id="revision-retry">Retry</button>
<div id="revision-details"></div>
<div class="draft-actions">
<button id="revision-prev" type="button" class="button">Previous page</button>
<button id="revision-next" type="button" class="button">Next page</button>
<button id="revision-restore" type="button" class="button"><span>Restore revision</span> B</button>
</div><div class="draft-actions review-actions">
<button id="revision-review" class="button" type="button"><span>Reuse analysis</span> A → B</button>
<input id="revision-review-input" type="file" accept=".json,application/json" hidden/>
<div id="merge-reviews" hidden>
<label><span id="review-left-id"></span> <input id="review-left" type="file" accept=".json,application/json"/></label>
<label><span id="review-right-id"></span> <input id="review-right" type="file" accept=".json,application/json"/></label>
<button type="button" class="button" id="review-combine"><span>Combine parent analyses</span> → B</button>
</div>
<output class="small" id="revision-reuse-count" aria-live="polite"></output>
</div><div id="revision-analysis"></div><div class="draft-actions exchange-actions">
<button id="delta-export" class="button" type="button"><span>Export changes</span> B → ●</button>
<button id="delta-open" class="button" type="button">Open changes</button>
<button id="delta-bases" class="button" type="button"><span>Share revision fingerprints</span> A + B</button>
<button id="delta-compact" class="button" type="button"><span>Export using received fingerprints</span> B → ●</button>
<input id="delta-offer" type="file" accept=".json,application/json" hidden/>
<input id="delta-input" type="file" accept=".json,application/json" hidden/>
</div>
<section id="merge-panel" hidden>
<h3>Conflict resolution</h3>
<output id="merge-summary"></output>
<div id="merge-bases" hidden></div>
<div id="merge-choices"></div>
<button id="merge-preview" class="button" type="button">Preview changes</button>
<section id="merge-result" tabindex="-1" hidden></section>
<div class="draft-actions">
<button id="merge-apply" class="button" type="button" disabled>Apply merge</button>
<button id="merge-cancel" class="button" type="button">Cancel preview</button>
</div>
</section></section>
    <p class="muted small" id="draft-message" role="status"></p>
    <div class="dialog-actions"><button id="draft-close" class="button" type="button">Close</button></div></dialog>`;
  const find = <T extends HTMLElement>(id: string): T =>
    (host.querySelector<T>(`#${id}`) ?? dialog.querySelector<T>(`#${id}`))!;
  const dialog: HTMLDialogElement = find<HTMLDialogElement>('drafts-dialog');
  const toggle = find<HTMLInputElement>('draft-autosave');
  const list = find<HTMLSelectElement>('draft-list');
  const message = find('draft-message');
  const abort = new AbortController(),
    { signal } = abort;
  const store = new DraftStore();
  let disposed = false,
    listSequence = 0;
  let pending: StudioTabTask | undefined;
  let deletion: { id: string; revision: number | null } | undefined;
  let entries = new Map<string, DraftEntry | null>();
  toggle.checked = options.autosave;
  let checkpointCompletion: ReturnType<StudioDiagnostics['begin']> | undefined;
  const histories = new DraftHistory();
  const historyToggle = find<HTMLInputElement>('history-autosave');
  const captureButton = find<HTMLButtonElement>('revision-capture');
  const boardOnly = find<HTMLButtonElement>('draft-board-only');
  const autosave = new DraftAutosave(
    controller,
    options.filename,
    draftAutosavePort(store),
    toggle.checked,
    (status) => {
      if (status === 'saving') checkpointCompletion = options.diagnostics?.begin('checkpoint');
      else if (checkpointCompletion) {
        checkpointCompletion(
          status === 'saved'
            ? { status: 'success' }
            : ['idle', 'off'].includes(status)
              ? { status: 'cancelled' }
              : { status: 'failure', failure: describeDiagnosticFailure('storage', status) },
        );
        checkpointCompletion = undefined;
      }
      find('draft-status').setAttribute(
        'aria-live',
        ['idle', 'saving', 'saved', 'off'].includes(status) ? 'off' : 'polite',
      );
      setUiText(find('draft-status'), statusText[status]);
      find<HTMLButtonElement>('draft-retry').disabled =
        status === 'saved' || status === 'idle' || status === 'saving' || status === 'off';
    },
    {
      ownerKey: () => workspace.active.draftOwner,
      captureHistory: () => histories.capture(workspace.active),
      captureStudy: () => options.study.captureDraft(workspace.active),
    },
  );
  const disposeWorkspace = workspace.beforeSwitch(() => {
    hideHistory();
    void autosave.flush();
  });
  setUiText(find('draft-status'), toggle.checked ? '' : statusText.off);
  find<HTMLButtonElement>('draft-retry').disabled = true;
  // Modal ownership is independent of the temporarily borrowed menu controls.
  document.body.append(dialog);
  const disposeLanguage = localizeUi(host);
  const disposeModalLanguage = localizeUi(dialog);
  function failure(error: unknown): void {
    setUiText(message, statusText[error instanceof DraftError ? error.code : 'failed']);
  }
  function controls(): void {
    const busy = pending !== undefined;
    for (const id of ['draft-restore', 'draft-delete', 'draft-backup'])
      find<HTMLButtonElement>(id).disabled = busy || !list.value;
    find<HTMLButtonElement>('backup-open').disabled = busy;
    find<HTMLButtonElement>('document-history').disabled = busy;
    find<HTMLButtonElement>('document-save').disabled = busy;
    find<HTMLButtonElement>('history-preview').disabled = busy;
    historyToggle.disabled = busy || !toggle.checked;
    captureButton.disabled = busy;
    boardOnly.disabled = busy;
    find('revision-panel').toggleAttribute('inert', busy);
    list.disabled = busy;
    find('draft-delete-cancel').hidden = !deletion;
    setUiText(find('draft-delete'), deletion ? 'Confirm delete' : 'Delete draft');
  }
  function resetDeletion(): void {
    if (deletion) setUiText(message, '');
    deletion = undefined;
  }
  async function refresh(): Promise<void> {
    boardOnly.hidden = true;
    resetDeletion();
    controls();
    const sequence = ++listSequence;
    try {
      const result = await store.list();
      if (disposed || sequence !== listSequence) return;
      resetDeletion();
      const selected = list.value;
      entries = new Map(result.entries.map((item) => [item.id, item.entry]));
      list.replaceChildren();
      for (const item of [...result.entries].sort(
        (a, b) => (b.entry?.updatedAt ?? 0) - (a.entry?.updatedAt ?? 0),
      )) {
        const option = document.createElement('option');
        option.value = item.id;
        if (item.entry)
          option.textContent = `${item.entry.filename} · ${new Intl.DateTimeFormat(getUiLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(item.entry.updatedAt)}`;
        else setUiText(option, 'Invalid draft');
        list.append(option);
      }
      if (entries.has(selected)) list.value = selected;
      if (!result.total) {
        const empty = document.createElement('option');
        empty.value = '';
        setUiText(empty, 'No saved drafts');
        list.append(empty);
      }
      controls();
    } catch (error) {
      if (!disposed && sequence === listSequence) failure(error);
    }
  }
  async function restore(
    value: unknown,
    state: ReturnType<RecordController['getState']>,
    task: StudioTabTask,
    history?: DocumentSession,
  ): Promise<void> {
    if (!task.current() || !dialog.open) return;
    if (task.target.board.controller.getState() !== state) {
      setUiText(message, 'Record changed. Try again.');
      return;
    }
    const closeAfterRestore = () => {
      if (!dialog.open) return;
      dialog.close();
      const opener = find('drafts-open');
      (opener.checkVisibility() ? opener : document.getElementById('board-menu'))?.focus({
        preventScroll: true,
      });
    };
    if (
      isDraftEntry(value) &&
      'study' in value &&
      value.study !== undefined &&
      'checkpoint' in value
    ) {
      const { board } = task.target;
      const draft = value as StudioDraft;
      const prepared = await prepareStudyProjectAsync(
        board.controller,
        {
          ...draft.study!,
          schemaVersion: 'banora.study-project/v1',
          checkpoint: draft.checkpoint,
        },
        { signal: task.signal, allowUnverifiedReview: true },
      );
      if (!task.current() || !dialog.open) return;
      if (board.controller.getState() !== state) {
        setUiText(message, 'Record changed. Try again.');
        return;
      }
      await options.replace(prepared.preview, draft.filename, task, () => {
        if (history) histories.attach(board, history, true);
        options.study.restoreStudy(board, prepared);
        closeAfterRestore();
      });
      return;
    }
    if (
      value &&
      typeof value === 'object' &&
      'schemaVersion' in value &&
      (value.schemaVersion === 'banora.checkpoint/v3' ||
        value.schemaVersion === 'banora.checkpoint/v2')
    ) {
      if (
        value.schemaVersion === 'banora.checkpoint/v2' &&
        !window.confirm(
          translateUi(
            'Convert this v2 backup to a v3 copy? Missing merge parents cannot be recovered.',
          ),
        )
      )
        return;
      const session = DocumentSession.open(value);
      const board = task.target.board;
      await options.replace(session.exportLegacy(), 'document.sgf', task, () => {
        histories.attach(board, session);
        closeAfterRestore();
      });
      return;
    }
    const prepared = prepareDraftRestore(value);
    await options.replace(prepared.checkpoint, prepared.filename, task, () => {
      if (history) histories.attach(task.target.board, history, true);
      closeAfterRestore();
    });
  }
  async function operation(
    kind: 'replace' | 'recovery-export' | 'draft-delete',
    action: (task: StudioTabTask) => Promise<void>,
  ): Promise<void> {
    if (pending || disposed || !dialog.open) return;
    const task = workspace.beginTask(kind);
    pending = task;
    const clear = () => {
      if (pending !== task) return;
      pending = undefined;
      controls();
    };
    task.signal.addEventListener('abort', clear, { once: true });
    controls();
    setUiText(message, '');
    try {
      await action(task);
    } catch (error) {
      if (task.current() && dialog.open) failure(error);
    } finally {
      task.finish();
      task.signal.removeEventListener('abort', clear);
      clear();
    }
  }
  function downloadBackup(backup: unknown, filename: string, review = false): void {
    const complete = options.diagnostics?.begin('backup');
    let url: string | undefined;
    try {
      const blob = new Blob(
        [review && typeof backup === 'string' ? backup : JSON.stringify(backup)],
        { type: 'application/json' },
      );
      if (blob.size > DRAFT_BACKUP_BYTES) throw new DraftError('invalid');
      url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeDraftFilename(filename).replace(/\.sgf$/i, '')}.banora${review ? '-review' : ''}.json`;
      (dialog.open ? dialog : document.body).append(link);
      link.click();
      link.remove();
      setUiText(message, 'Backup download started.');
      complete?.({ status: 'success' });
    } catch (error) {
      complete?.({
        status: 'failure',
        failure: describeDiagnosticFailure(
          'storage',
          error instanceof DraftError ? error.code : 'failed',
        ),
      });
      failure(error);
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url!), 30_000);
    }
  }
  const panel = find('revision-panel'),
    from = find<HTMLSelectElement>('revision-from'),
    to = find<HTMLSelectElement>('revision-to');
  const restoreButton = find<HTMLButtonElement>('revision-restore');
  let revisionView: ReturnType<typeof createRevisionView> | undefined;
  const cancelComparison = find<HTMLButtonElement>('revision-cancel'),
    retryComparison = find<HTMLButtonElement>('revision-retry');
  const analysisRows = find('revision-analysis');
  function clearAnalysis() {
    analysisRows.replaceChildren();
    find('revision-reuse-count').textContent = '';
  }
  const budgetOutput = find('history-budget');
  function previewHistory(board: StudioBoard) {
    budgetOutput.textContent = '';
    const { save } = histories.entry(board);
    const value = save.preview();
    const amounts = [value.remainingRevisions, value.remainingWork, value.remainingBytes];
    budgetOutput.textContent =
      translateUi('Remaining after save (revisions / work / bytes)') +
      ' · ' +
      amounts.map((n) => (n < 0 ? '⚠ ' + n : String(n))).join(' / ');
    if (!value.fits) {
      budgetOutput.textContent +=
        ' · ' + translateUi('History full. Download the current board without history.');
      find('backup-save').focus();
      return;
    }
    return save;
  }
  function createRevisionView(board: StudioBoard) {
    const editor = board.controller;
    const entry = histories.entry(board);
    if (
      JSON.stringify(entry.session.exportLegacy()) !== JSON.stringify(editor.createCheckpoint())
    ) {
      const fits = !!previewHistory(board);
      captureButton.hidden = !fits;
      if (fits) captureButton.focus();
      setUiText(message, fits ? 'Save changes to history' : statusText.historyFull);
      return;
    }
    captureButton.hidden = true;
    const state = editor.getState(),
      session = entry.session;
    const base = session.getSnapshot().revisionId;
    const revisions = session.listRevisions();
    const numbers = new Map(revisions.map((item, i) => [item.revisionId, i]));
    for (const select of [from, to]) {
      select.replaceChildren(
        ...revisions.map((item, i) => {
          const parent = item.parentRevisionIds.length
            ? ' ← ' +
              item.parentRevisionIds.map((id) => '#' + numbers.get(id)).join(' + ') +
              (item.incompleteProvenance ? ' + ?' : '')
            : '';
          return new Option(
            (item.current ? '● ' : '') +
              '#' +
              i +
              parent +
              ' · ' +
              (item.transactionId ?? item.revisionId).slice(0, 36) +
              ' · Δ' +
              item.changedNodeCount,
            item.revisionId,
          );
        }),
      );
    }
    from.value = base;
    to.value =
      revisions.find((item) => item.current)?.parentRevisionIds[0] ?? revisions.at(-1)!.revisionId;
    let comparison: StudioTabTask | undefined;
    let move: ((delta: number) => void) | undefined;
    function cancel() {
      comparison?.cancel();
      comparison = undefined;
      cancelComparison.hidden = true;
      retryComparison.hidden = false;
      setUiText(find('revision-count'), 'Cancelled');
    }
    function compare() {
      comparison?.cancel();
      move = undefined;
      const task = workspace.beginTask();
      comparison = task;
      const a = from.value,
        b = to.value;
      cancelComparison.hidden = false;
      retryComparison.hidden = true;
      delete find('revision-count').dataset.uiText;
      find('revision-count').textContent = 'A → B …';
      find('revision-details').replaceChildren();
      find<HTMLButtonElement>('revision-prev').disabled = true;
      find<HTMLButtonElement>('revision-next').disabled = true;

      clearAnalysis();
      const leftRevision = revisions[numbers.get(a)!]!,
        rightRevision = revisions[numbers.get(b)!]!;
      const parents = rightRevision.parentRevisionIds;
      const singlePage =
        a === b ||
        (parents[0] === a && rightRevision.changedNodeCount <= 10) ||
        (leftRevision.parentRevisionIds[0] === b && leftRevision.changedNodeCount <= 10);
      find('merge-reviews').hidden = parents.length !== 2;
      for (const [i, side] of ['left', 'right'].entries()) {
        find<HTMLInputElement>('review-' + side).value = '';
        find('review-' + side + '-id').textContent =
          parents.length === 2 ? '#' + numbers.get(parents[i]!) : '';
      }
      restoreButton.disabled = to.value === base;
      const unavailable = to.value === base || session.ancestryOf(to.value) === 'unrelated';
      find<HTMLButtonElement>('delta-export').disabled = unavailable;
      find<HTMLButtonElement>('delta-compact').disabled = unavailable;

      const current = () =>
        task.current() &&
        dialog.open &&
        comparison === task &&
        from.value === a &&
        to.value === b &&
        editor.getState() === state &&
        session.getSnapshot().revisionId === base;
      async function run() {
        try {
          const diff = singlePage
            ? session.compareRevisions(a, b)
            : await session.compareRevisionsAsync(a, b, { signal: task.signal });
          if (!current()) return;
          let page = 0;
          const left = session.getRevision(diff.from),
            right = session.getRevision(diff.to);
          const rows = comparisonPages(diff, 'history');
          function render() {
            find('revision-count').textContent =
              'A → B   +' +
              diff.added.length +
              '   −' +
              diff.removed.length +
              '   Δ' +
              diff.modified.length +
              '   ·   ' +
              (page + 1) +
              ' / ' +
              rows.count;
            const details = find('revision-details');
            details.replaceChildren(selectionChange(left, right));
            details.scrollTop = 0;
            for (const target of rows.read(page))
              appendChange(details, describeChange(left, right, target));
            find<HTMLButtonElement>('revision-prev').disabled = page === 0;
            find<HTMLButtonElement>('revision-next').disabled = page + 1 >= rows.count;
          }
          render();
          move = (delta: number) => {
            page += delta;
            render();
          };
        } catch {
          if (!current()) return;
          retryComparison.hidden = false;
          setUiText(find('revision-count'), 'Record changed. Try again.');
        } finally {
          task.finish();
          if (comparison === task) {
            comparison = undefined;
            cancelComparison.hidden = true;
          }
        }
      }
      void run();
    }
    compare();
    const invalidate = () => {
      if (editor.getState() !== state || session.getSnapshot().revisionId !== base) hideHistory();
    };
    const stopEditor = editor.subscribe(invalidate);
    const stopSession = session.subscribe(invalidate);
    return {
      cancel,
      dispose() {
        stopEditor();
        stopSession();
        cancel();
      },
      source(task: StudioTabTask) {
        if (
          task.target.board !== board ||
          editor.getState() !== state ||
          session.getSnapshot().revisionId !== base
        )
          throw new Error('Stale editor');
        return { board, session };
      },
      refresh: compare,
      move: (delta: number) => move?.(delta),
      restore: async (task: StudioTabTask, after?: () => void, guard?: () => void) => {
        if (
          board !== task.target.board ||
          editor.getState() !== state ||
          session.getSnapshot().revisionId !== base
        ) {
          setUiText(message, 'Record changed. Try again.');
          return;
        }
        const target = to.value;
        const enabled = histories.enabled(board);
        await options.replace(
          session.exportRevision(target),
          board.filename,
          task,
          () => {
            session.restoreRevision(target, base);
            histories.attach(board, session, enabled);
            dialog.close();
            after?.();
          },
          guard,
        );
      },
    };
  }
  const mergePanel = find('merge-panel'),
    mergeBases = find('merge-bases'),
    mergeChoices = find('merge-choices'),
    mergePreview = find<HTMLButtonElement>('merge-preview'),
    mergeResult = find('merge-result'),
    mergeApply = find<HTMLButtonElement>('merge-apply');
  let previewAction: ((task: StudioTabTask) => Promise<void>) | undefined;
  let mergeComparison: StudioTabTask | undefined;
  function discardCandidate() {
    mergeComparison?.cancel();
    mergeComparison = undefined;
    mergePreview.removeAttribute('aria-busy');
    mergeAction = undefined;
    mergeApply.disabled = true;
    mergeResult.hidden = true;
    mergeResult.replaceChildren();
  }
  let mergeAction: ((task: StudioTabTask) => Promise<void>) | undefined;
  function clearMerge() {
    previewAction = undefined;
    discardCandidate();
    mergePanel.hidden = true;
    mergeBases.hidden = true;
    mergeBases.replaceChildren();
    mergeChoices.replaceChildren();
  }
  function exchange(
    kind: 'replace' | 'recovery-export',
    action: (task: StudioTabTask) => Promise<void>,
  ) {
    void operation(kind, async (task) => {
      try {
        await action(task);
      } catch {
        if (task.current() && dialog.open) setUiText(message, 'Cannot merge these changes.');
      }
    });
  }
  find('delta-bases').addEventListener(
    'click',
    () =>
      exchange('recovery-export', async (task) => {
        const view = revisionView!;
        const { session, board } = view.source(task);
        const offer = await session.createBaseOffer([...new Set([from.value, to.value])]);
        if (!task.current() || !dialog.open || revisionView !== view) return;
        view.source(task);
        downloadBackup(offer, board.filename.replace(/\.sgf$/i, '') + '.bases.sgf');
      }),
    { signal },
  );
  function exportDelta(file?: File) {
    exchange('recovery-export', async (task) => {
      const view = revisionView!;
      const { session, board } = view.source(task);
      const base = to.value;
      if (file && file.size > 64 * 1024) throw new RangeError();
      const offer = file ? JSON.parse(await file.text()) : undefined;
      if (!task.current() || !dialog.open || revisionView !== view) return;
      const delta = await session.createDelta(base, { offer });
      if (task.current() && dialog.open && revisionView === view && to.value === base) {
        view.source(task);
        downloadBackup(delta, board.filename.replace(/\.sgf$/i, '') + '.delta.sgf');
      }
    });
  }
  find('delta-export').addEventListener('click', () => exportDelta(), { signal });
  const offerInput = find<HTMLInputElement>('delta-offer');
  find('delta-compact').addEventListener('click', () => offerInput.click(), { signal });
  offerInput.addEventListener(
    'change',
    () => {
      const file = offerInput.files?.[0];
      offerInput.value = '';
      if (file) exportDelta(file);
    },
    { signal },
  );
  const reviewInput = find<HTMLInputElement>('revision-review-input');
  find('revision-review').addEventListener('click', () => reviewInput.click(), { signal });
  reviewInput.addEventListener(
    'change',
    () => {
      const file = reviewInput.files?.[0];
      reviewInput.value = '';
      if (!file) return;
      reuse(file);
    },
    { signal },
  );
  const leftFile = find<HTMLInputElement>('review-left'),
    rightFile = find<HTMLInputElement>('review-right');
  for (const input of [leftFile, rightFile])
    input.addEventListener(
      'change',
      () => {
        clearAnalysis();
      },
      { signal },
    );
  find('review-combine').addEventListener(
    'click',
    () => {
      const left = leftFile.files?.[0],
        right = rightFile.files?.[0];
      if (!left || !right) {
        setUiText(message, 'Check both review files and parent order.');
        return;
      }
      reuse(left, right);
    },
    { signal },
  );
  function reuse(file: File, second?: File) {
    void operation('recovery-export', async (task) => {
      const view = revisionView!;
      const { board, session } = view.source(task);
      const a = from.value,
        b = to.value;
      const sameInput = () =>
        dialog.open &&
        view === revisionView &&
        from.value === a &&
        (!second || (leftFile.files?.[0] === file && rightFile.files?.[0] === second)) &&
        to.value === b;
      const active = () => task.current() && sameInput();
      const output = find('revision-reuse-count');
      clearAnalysis();
      try {
        const { AnalysisReview, ANALYSIS_REVIEW_LIMITS } = await import('@0disoft/banora/analysis');
        const read = async (input: File) => {
          if (input.size > ANALYSIS_REVIEW_LIMITS.bytes) throw new RangeError();
          return new TextDecoder('utf-8', { fatal: true }).decode(await input.arrayBuffer());
        };
        const text = await read(file);
        if (!active()) return;
        const merged = second
          ? await AnalysisReview.rebaseMerge(session, b, text, await read(second))
          : undefined;
        const next =
          merged?.review ??
          (await AnalysisReview.rebaseArchive(
            session.getRevision(a),
            session.getRevision(b),
            text,
          ));
        const payload = next.readyCount ? await next.save() : null;
        if (!active()) return;
        view.source(task);
        output.textContent =
          translateUi('Reuse analysis') + ' · ' + next.readyCount + ' / ' + next.rows.length;
        if (merged) {
          output.textContent +=
            ' · ' +
            find('review-left-id').textContent +
            ' ' +
            merged.left.length +
            ' · ' +
            find('review-right-id').textContent +
            ' ' +
            merged.right.length +
            ' · ' +
            translateUi('Shared') +
            ' ' +
            merged.shared.length +
            ' · ' +
            translateUi('Conflicting results') +
            ' ' +
            merged.conflicts.length +
            ' · ' +
            translateUi('Reanalyze') +
            ' ' +
            merged.pending.length;
        }
        const restore = session.getSnapshot().revisionId !== b;
        showRevisionAnalysis(analysisRows, next, restore, (indices) => {
          if (!sameInput() || pending) return;
          if (options.reviewBusy())
            return setUiText(message, 'Finish the current review operation first.');
          if (
            restore &&
            !window.confirm(translateUi('Restore B and plan reanalysis') + ' · ' + b + '?')
          )
            return;
          void operation(restore ? 'replace' : 'recovery-export', async (owner) => {
            const guard = () => {
              if (!owner.current() || !sameInput() || options.reviewBusy())
                throw Error('Stale review selection');
              view.source(owner);
            };
            try {
              guard();
              const progress = await next.saveProgress();
              guard();
              const open = options.prepareReview(board, progress, indices);
              if (restore) await view.restore(owner, open, guard);
              else {
                dialog.close();
                open();
              }
            } catch {
              if (owner.current() && dialog.open) setUiText(message, 'Record changed. Try again.');
            }
          });
        });
        if (payload)
          downloadBackup(
            payload,
            merged ? board.filename.replace(/\.sgf$/i, '') + '.merged.sgf' : board.filename,
            true,
          );
        else setUiText(message, 'Reanalyze');
      } catch {
        if (active())
          setUiText(
            message,
            second ? 'Check both review files and parent order.' : 'No matching analysis.',
          );
      }
    });
  }
  const deltaInput = find<HTMLInputElement>('delta-input');
  find('delta-open').addEventListener('click', () => deltaInput.click(), { signal });
  deltaInput.addEventListener(
    'change',
    () => {
      const file = deltaInput.files?.[0];
      deltaInput.value = '';
      if (!file) return;
      clearMerge();
      exchange('replace', async (task) => {
        const view = revisionView!;
        const { session, board } = view.source(task);
        if (file.size > DRAFT_BACKUP_BYTES) throw new RangeError();
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        if (!task.current() || !dialog.open || revisionView !== view) return;
        const input: unknown = JSON.parse(text);
        let selector: HTMLSelectElement | undefined;
        async function review(owner: StudioTabTask) {
          discardCandidate();
          previewAction = undefined;
          mergePreview.disabled = true;
          mergeChoices.replaceChildren();
          find('merge-summary').textContent = '';
          const requested = selector?.value;
          if (selector && !requested) return;
          view.source(owner);
          let preview: Awaited<ReturnType<DocumentSession['previewMerge']>>;
          try {
            preview = await session.previewMerge(input, {
              mergeIndependentDeletions: true,
              commonRevision: requested,
            });
          } catch (error) {
            if (!owner.current() || !dialog.open || revisionView !== view) return;
            view.source(owner);
            if (error instanceof DeltaBaseError) {
              setUiText(
                message,
                'Missing revision. Request the full changes without fingerprints.',
              );
              return;
            }
            if (!(error instanceof MergeBaseError)) throw error;
            if (error.code === 'incomplete-history') {
              setUiText(message, 'Share a new backup before merging this incomplete history.');
              return;
            }
            if (error.code !== 'ambiguous-base') throw error;
            const label = document.createElement('label');
            label.className = 'draft-selection';
            label.textContent = translateUi('Choose a common revision');
            const select = document.createElement('select');
            selector = select;
            select.id = 'merge-common';
            select.add(new Option('—', ''));
            const revisions = session.listRevisions();
            for (const id of error.candidates) {
              const index = revisions.findIndex((row) => row.revisionId === id);
              select.add(
                new Option(
                  '#' + index + ' · ' + (revisions[index]?.transactionId ?? id) + ' · ' + id,
                  id,
                ),
              );
            }
            select.addEventListener('change', () => exchange('replace', review));
            label.append(select);
            mergeBases.replaceChildren(label);
            mergeBases.hidden = false;
            mergePanel.hidden = false;
            select.focus();
            return;
          }
          if (!owner.current() || !dialog.open || revisionView !== view) return;
          view.source(owner);
          preview.assertFresh();
          const summary = find('merge-summary');
          const common = session
            .listRevisions()
            .findIndex((row) => row.revisionId === preview.commonRevision);
          const references = document.createElement('small');
          references.textContent =
            preview.incomingRevision.slice(0, 12) + ' → ' + preview.localRevision.slice(0, 12);
          summary.replaceChildren(references);
          for (const text of [
            translateUi('Common ancestor') + ' #' + common,
            translateUi('Already applied') + ' ' + preview.alreadyAppliedRevisions,
            translateUi('Pending revisions') + ' ' + preview.pendingRevisions,
            'Δ ' + preview.incomingChanges,
          ]) {
            const item = document.createElement('span');
            item.textContent = text;
            summary.append(item);
          }
          const snapshot = mountConflictChoices(mergeChoices, preview, (complete) => {
            discardCandidate();
            mergePreview.disabled = preview.mode === 'unchanged' || !complete;
          });
          previewAction = async (current) => {
            view.source(current);
            const { choices, assertCurrent } = snapshot();
            const merged = preview.resolve(choices);
            const diff = await merged.compareRevisionsAsync(
              preview.localRevision,
              merged.getSnapshot().revisionId,
              { signal: current.signal },
            );
            if (
              !current.current() ||
              !dialog.open ||
              revisionView !== view ||
              mergeComparison !== current
            )
              return;
            view.source(current);
            assertCurrent();
            showMergeResult(mergeResult, merged, diff);
            mergeApply.disabled = false;
            mergeAction = async (approval) => {
              view.source(approval);
              const guard = () => {
                if (
                  !approval.current() ||
                  !dialog.open ||
                  revisionView !== view ||
                  selector?.value !== requested
                )
                  throw Error('Stale merge');
                assertCurrent();
              };
              guard();

              const enabled = histories.enabled(board);
              await options.replace(
                merged.exportLegacy(),
                board.filename,
                approval,
                () => {
                  histories.attach(board, merged, enabled);
                  dialog.close();
                },
                guard,
              );
            };
          };
          mergePanel.hidden = false;
          mergePanel.scrollIntoView({ block: 'nearest' });
        }
        await review(task);
      });
    },
    { signal },
  );
  mergePreview.addEventListener(
    'click',
    () => {
      if (!previewAction || pending || disposed || !dialog.open) return;
      discardCandidate();
      const task = workspace.beginTask();
      mergeComparison = task;
      setUiText(message, '');
      mergePreview.setAttribute('aria-busy', 'true');
      void previewAction(task)
        .catch(() => {
          if (task.current() && dialog.open) setUiText(message, 'Cannot merge these changes.');
        })
        .finally(() => {
          task.finish();
          if (mergeComparison === task) {
            mergeComparison = undefined;
            mergePreview.removeAttribute('aria-busy');
          }
        });
    },
    { signal },
  );
  find('merge-cancel').addEventListener(
    'click',
    () => {
      clearMerge();
      find('delta-open').focus();
    },
    { signal },
  );
  mergeApply.addEventListener(
    'click',
    () => {
      if (mergeAction) exchange('replace', mergeAction);
    },
    { signal },
  );
  function hideHistory() {
    clearAnalysis();
    revisionView?.dispose();
    clearMerge();
    panel.hidden = true;
    revisionView = undefined;
  }
  dialog.addEventListener('close', hideHistory, { signal });
  find('document-history').addEventListener(
    'click',
    () => {
      try {
        hideHistory();
        revisionView = createRevisionView(workspace.active);
        if (!revisionView) {
          hideHistory();
          return;
        }
        panel.hidden = false;
        to.focus();
      } catch (error) {
        hideHistory();
        failure(error);
      }
    },
    { signal },
  );
  for (const select of [from, to])
    select.addEventListener(
      'change',
      () => {
        clearMerge();
        revisionView?.refresh();
      },
      { signal },
    );
  cancelComparison.addEventListener('click', () => revisionView?.cancel(), { signal });
  retryComparison.addEventListener('click', () => revisionView?.refresh(), { signal });
  find('revision-prev').addEventListener('click', () => revisionView?.move(-1), { signal });
  find('revision-next').addEventListener('click', () => revisionView?.move(1), { signal });
  restoreButton.addEventListener(
    'click',
    () => {
      void operation('replace', async (task) => revisionView?.restore(task));
    },
    { signal },
  );
  captureButton.addEventListener(
    'click',
    () => {
      try {
        const save = previewHistory(workspace.active);
        if (!save) return;
        save();
        setUiText(message, '');
        find('document-history').click();
      } catch (error) {
        failure(error);
      }
    },
    { signal },
  );
  find('history-preview').addEventListener(
    'click',
    () => {
      try {
        previewHistory(workspace.active);
      } catch (error) {
        failure(error);
      }
    },
    { signal },
  );
  find('document-save').addEventListener(
    'click',
    () => {
      const task = workspace.beginTask('recovery-export');
      const { filename } = task.target.board;
      try {
        const save = previewHistory(task.target.board);
        if (!save) return;
        downloadBackup(save(), filename.replace(/\.sgf$/i, '') + '.v3.sgf');
      } catch (error) {
        failure(error);
      } finally {
        task.finish();
      }
    },
    { signal },
  );
  function allowLegacyExport() {
    return window.confirm(
      translateUi('This copy omits revision history and stable references. Download v1?'),
    );
  }
  function download(): void {
    if (histories.hasHistory(workspace.active) && !allowLegacyExport()) return;
    const task = workspace.beginTask('recovery-export');
    const { controller: source, filename } = task.target.board;
    try {
      const backup: StudioDraft = {
        schemaVersion: 'banora.studio-draft/v1',
        id: crypto.randomUUID(),
        filename: safeDraftFilename(filename),
        updatedAt: Date.now(),
        revision: 1,
        checkpoint: source.createCheckpoint(),
      };
      downloadBackup(backup, backup.filename);
    } catch (error) {
      failure(error);
    } finally {
      task.finish();
    }
  }
  find('draft-backup').addEventListener(
    'click',
    () => {
      const id = list.value,
        filename = entries.get(id)?.filename ?? 'unrecognized-draft';
      void operation('recovery-export', async (task) => {
        const data = await store.get(id);
        if (task.current() && dialog.open) {
          if (data === undefined) throw new DraftError('invalid');
          if (isDraftEntry(data) && 'historyToken' in data) {
            if (!allowLegacyExport()) return;
            const { historyToken: _token, ...portable } = data;
            downloadBackup(portable, filename);
          } else downloadBackup(data, filename);
        }
      });
    },
    { signal },
  );
  find('drafts-open').addEventListener(
    'click',
    () => {
      budgetOutput.textContent = '';
      captureButton.hidden = true;
      boardOnly.hidden = true;
      historyToggle.checked = histories.enabled(workspace.active);
      if (!dialog.open) dialog.showModal();
      setUiText(message, '');
      void refresh();
    },
    { signal },
  );
  find('draft-close').addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener(
    'close',
    () => {
      if (dialog.open) return;
      deletion = undefined;
      pending?.cancel();
      controls();
      const opener = find('drafts-open');
      (opener.checkVisibility() ? opener : document.getElementById('board-menu'))?.focus({
        preventScroll: true,
      });
    },
    { signal },
  );
  toggle.addEventListener(
    'change',
    () => {
      autosave.setEnabled(toggle.checked);
      controls();
      options.onAutosaveChange(toggle.checked);
    },
    { signal },
  );
  historyToggle.addEventListener(
    'change',
    () => {
      try {
        if (
          !historyToggle.checked &&
          histories.enabled(workspace.active) &&
          !window.confirm(
            translateUi(
              'The next autosave will remove saved history. Download a v3 backup first. Turn off history?',
            ),
          )
        ) {
          historyToggle.checked = true;
          return;
        }
        histories.enable(workspace.active, historyToggle.checked);
        autosave.studyChanged();
        void autosave.flush();
      } catch (error) {
        historyToggle.checked = histories.enabled(workspace.active);
        failure(error);
      }
    },
    { signal },
  );
  find('draft-retry').addEventListener('click', () => autosave.retry(), { signal });
  find('draft-refresh').addEventListener(
    'click',
    () => {
      void refresh();
    },
    { signal },
  );
  list.addEventListener(
    'change',
    () => {
      resetDeletion();
      controls();
    },
    { signal },
  );
  find('draft-delete-cancel').addEventListener(
    'click',
    () => {
      deletion = undefined;
      setUiText(message, '');
      controls();
      find('draft-delete').focus();
    },
    { signal },
  );
  let fallback: { id: string; revision: number; token: unknown } | undefined;
  function restoreStored(skipHistory: boolean) {
    const id = list.value;
    const expected = fallback;
    fallback = undefined;
    boardOnly.hidden = true;
    void operation('replace', async (task) => {
      const state = task.target.board.controller.getState();
      const value = await store.get(id);
      if (
        skipHistory &&
        (!expected ||
          expected.id !== id ||
          !isDraftEntry(value) ||
          value.id !== id ||
          value.revision !== expected.revision ||
          !('historyToken' in value) ||
          value.historyToken !== expected.token)
      )
        throw new DraftError('conflict');
      let history: DocumentSession | undefined;
      if (!skipHistory && isDraftEntry(value) && 'historyToken' in value) {
        try {
          if (value.id !== id) throw new DraftError('invalid');
          const input = await store.readHistory(id, value.revision, value.historyToken);
          if (!task.current() || !dialog.open) return;
          history = verifiedHistory(input, prepareDraftRestore(value).checkpoint);
        } catch (error) {
          if (
            task.current() &&
            dialog.open &&
            list.value === id &&
            value.id === id &&
            (!(error instanceof DraftError) || error.code === 'invalid')
          ) {
            fallback = { id, revision: value.revision, token: value.historyToken };
            boardOnly.hidden = false;
            throw new DraftError('invalid');
          }
          throw error;
        }
      }
      await restore(value, state, task, history);
    });
  }
  list.addEventListener(
    'change',
    () => {
      boardOnly.hidden = true;
    },
    { signal },
  );
  find('draft-restore').addEventListener('click', () => restoreStored(false), { signal });
  boardOnly.addEventListener('click', () => restoreStored(true), { signal });
  find('draft-delete').addEventListener(
    'click',
    () => {
      if (!deletion) {
        deletion = { id: list.value, revision: entries.get(list.value)?.revision ?? null };
        setUiText(message, 'Delete this saved draft?');
        controls();
        return;
      }
      const { id, revision } = deletion;
      deletion = undefined;
      controls();
      void operation('draft-delete', async (task) => {
        if (id === autosave.getOwnerId()) {
          toggle.checked = false;
          toggle.dispatchEvent(new Event('change'));
          await autosave.idle();
        }
        if (!task.current() || !dialog.open) return;
        await store.remove(id, revision);
        if (!task.current() || !dialog.open) return;
        await refresh();
        if (task.current() && dialog.open) setUiText(message, 'Draft deleted.');
      });
    },
    { signal },
  );
  find('backup-save').addEventListener('click', download, { signal });
  find('backup-open').addEventListener(
    'click',
    () => find<HTMLInputElement>('backup-file').click(),
    { signal },
  );
  find<HTMLInputElement>('backup-file').addEventListener(
    'change',
    (event) => {
      const input = event.target as HTMLInputElement,
        file = input.files?.[0];
      input.value = '';
      if (!file) return;
      void operation('replace', async (task) => {
        const state = task.target.board.controller.getState();
        if (file.size > DRAFT_BACKUP_BYTES) throw new DraftError('invalid');
        let value: unknown;
        try {
          const text = await file.text();
          if (!task.current() || !dialog.open) return;
          value = JSON.parse(text);
        } catch {
          throw new DraftError('invalid');
        }
        await restore(value, state, task);
      });
    },
    { signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) void autosave.flush();
    },
    { signal },
  );
  controls();
  return {
    beforeReplace() {
      if (histories.enabled(workspace.active)) void autosave.flush();
    },
    studyChanged: () => autosave.studyChanged(),
    dispose() {
      if (disposed) return;
      disposed = true;
      hideHistory();
      disposeWorkspace();
      abort.abort();
      disposeLanguage();
      listSequence++;
      pending?.cancel();
      if (dialog.open) dialog.close();
      void autosave.close().finally(() => store.close());
      disposeModalLanguage();
      dialog.remove();
      host.replaceChildren();
    },
  };
}
