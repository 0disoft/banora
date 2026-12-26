import { DocumentSession } from '@0disoft/banora/automation';
import type { RecordController } from '@0disoft/banora/controller';
import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';
import { DraftAutosave } from './draft-session.js';
import { draftAutosavePort } from './draft-save-client.js';
import type { AutosaveStatus } from './draft-session.js';
import { DRAFT_BACKUP_BYTES, DraftError, DraftStore, safeDraftFilename } from './draft-store.js';
import type { DraftEntry, StudioDraft } from './draft-store.js';
import { localizeUi, setUiText, getUiLocale } from '../ui-language.js';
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
    replace(
      checkpoint: RecordCheckpoint | RecordCheckpointPreview,
      filename: string,
      task: StudioTabTask,
      restored: () => void,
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
    <label class="draft-selection"><span>Saved drafts</span><select id="draft-list"></select></label>
    <div class="draft-actions"><button id="draft-refresh" class="button" type="button">Refresh</button>
    <button id="draft-restore" class="button" type="button">Restore draft</button>
    <button id="draft-backup" class="button" type="button">Back up draft</button>
    <button id="draft-delete" class="button" type="button">Delete draft</button><button id="draft-delete-cancel" class="button" type="button" hidden>Cancel</button></div>
    <div class="draft-actions"><button id="backup-save" class="button" type="button">Download backup</button>
    <button id="document-save" class="button" type="button"><span>Download backup</span> v2</button>
    <button id="backup-open" class="button" type="button">Open backup</button><input id="backup-file" type="file" accept=".json,application/json" hidden/></div>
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
      captureStudy: () => options.study.captureDraft(workspace.active),
    },
  );
  const disposeWorkspace = workspace.beforeSwitch(() => {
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
    list.disabled = busy;
    find('draft-delete-cancel').hidden = !deletion;
    setUiText(find('draft-delete'), deletion ? 'Confirm delete' : 'Delete draft');
  }
  function resetDeletion(): void {
    if (deletion) setUiText(message, '');
    deletion = undefined;
  }
  async function refresh(): Promise<void> {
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
        options.study.restoreStudy(board, prepared);
        closeAfterRestore();
      });
      return;
    }
    if (
      value &&
      typeof value === 'object' &&
      'schemaVersion' in value &&
      value.schemaVersion === 'banora.checkpoint/v2'
    ) {
      const session = DocumentSession.open(value);
      const board = task.target.board;
      await options.replace(session.exportLegacy(), 'document.sgf', task, () => {
        attach(board.controller, session);
        closeAfterRestore();
      });
      return;
    }
    const prepared = prepareDraftRestore(value);
    await options.replace(prepared.checkpoint, prepared.filename, task, closeAfterRestore);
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
  function downloadBackup(backup: unknown, filename: string): void {
    const complete = options.diagnostics?.begin('backup');
    let url: string | undefined;
    try {
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      if (blob.size > DRAFT_BACKUP_BYTES) throw new DraftError('invalid');
      url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeDraftFilename(filename).replace(/\.sgf$/i, '')}.banora.json`;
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
  const editors = new WeakMap<
    RecordController,
    { generation: number; save: ReturnType<DocumentSession['bindEditor']> }
  >();
  function attach(editor: RecordController, session: DocumentSession) {
    const entry = {
      generation: editor.getState().recordGeneration,
      save: session.bindEditor(editor),
    };
    editors.set(editor, entry);
    return entry;
  }
  find('document-save').addEventListener(
    'click',
    () => {
      const task = workspace.beginTask('recovery-export');
      const { controller: editor, filename } = task.target.board;
      try {
        const previous = editors.get(editor);
        const entry =
          previous?.generation === editor.getState().recordGeneration
            ? previous
            : attach(editor, DocumentSession.migrate(editor.createCheckpoint()));
        downloadBackup(entry.save(), filename.replace(/\.sgf$/i, '') + '.v2.sgf');
      } catch (error) {
        failure(error);
      } finally {
        task.finish();
      }
    },
    { signal },
  );
  function download(): void {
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
          downloadBackup(data, filename);
        }
      });
    },
    { signal },
  );
  find('drafts-open').addEventListener(
    'click',
    () => {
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
      options.onAutosaveChange(toggle.checked);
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
  find('draft-restore').addEventListener(
    'click',
    () => {
      const id = list.value;
      void operation('replace', async (task) => {
        const state = task.target.board.controller.getState();
        await restore(await store.get(id), state, task);
      });
    },
    { signal },
  );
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
    studyChanged: () => autosave.studyChanged(),
    dispose() {
      if (disposed) return;
      disposed = true;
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
