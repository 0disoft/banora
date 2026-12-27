import { STUDY_PROJECT_LIMITS as limits } from '@0disoft/banora/study-project';
import { mountPuzzle, type PuzzleView } from '@0disoft/banora/puzzle-view';
import { featureText, getUiLocale } from '../ui-language.js';
import { listTraining, teachingSelection } from './training-store.js';
import type { TrainingSummary } from './training-store.js';
import type { TeachingResult } from './training-puzzle.js';
import type { StudioTabTask, StudioBoard } from './workspace.js';

type Attachment = { id: string; text: string };
export interface TeachingTarget {
  puzzleInventory(board: StudioBoard): readonly Attachment[];
  addReviewPuzzles(
    task: StudioTabTask,
    texts: readonly string[],
    verify?: () => Promise<boolean>,
  ): Promise<'added' | 'duplicate' | 'full' | 'invalid'>;
}
const t = featureText('training'),
  practice = featureText('practice');
const reasons = {
  source: 'sourceFailed',
  history: 'historyBlocked',
  changed: 'approvalChanged',
  failed: 'conversionFailed',
} as const;
const encoder = new TextEncoder();
export function remaining(entries: readonly Attachment[]) {
  const ids = new Set(entries.map((entry) => entry.id.toLowerCase()));
  const count = limits.puzzles - entries.length;
  const bytes =
    limits.puzzleBytes - entries.reduce((sum, entry) => sum + encoder.encode(entry.text).length, 0);
  return { count, bytes, duplicate: ids.size !== entries.length, full: count < 0 || bytes < 0 };
}
export function mountTeaching(
  host: HTMLElement,
  study: TeachingTarget,
  owner: () => StudioTabTask | undefined,
  items: () => TrainingSummary[],
  current: () => boolean,
) {
  host.innerHTML = `<button type="button" class="button" id="training-teach"></button>
 <span id="training-added" role="status"></span>
 <dialog id="training-lessons" aria-labelledby="training-heading">
 <h3 id="training-heading"></h3><p id="training-warning"></p>
 <div id="training-picks"></div>
 <p id="training-capacity" role="status"></p>
 <div class="review-actions"><button type="button" class="button" id="training-check"></button><button type="button" class="button primary" id="training-attach"></button>
 <button type="button" class="button" id="training-exit"></button></div></dialog><dialog id="training-preview" aria-labelledby="training-preview-name"><button type="button" class="button" id="training-preview-close"></button><p id="training-preview-name"></p><div id="training-preview-board"></div></dialog>`;
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>('#training-' + id)!;
  const open = find('teach'),
    dialog = find<HTMLDialogElement>('lessons'),
    picks = find('picks'),
    apply = find<HTMLButtonElement>('attach'),
    cancel = find('exit'),
    status = find('capacity'),
    added = find('added');
  const check = find<HTMLButtonElement>('check'),
    previewDialog = find<HTMLDialogElement>('preview');
  let player: PuzzleView | undefined;
  function closePreview() {
    player?.dispose();
    player = undefined;
    if (previewDialog.open) previewDialog.close();
  }
  previewDialog.oncancel = closePreview;
  find('preview-close').onclick = closePreview;
  let generation = 0,
    worker: Worker | undefined;
  function reset() {
    generation++;
    closePreview();
    check.onclick = null;
    worker?.terminate();
    worker = undefined;
    if (dialog.open) dialog.close();
    picks.replaceChildren();
    apply.onclick = null;
    added.textContent = '';
  }
  function translate() {
    reset();
    open.textContent = find('heading').textContent = t('teach');
    find('warning').textContent = t('checkpoint');
    apply.textContent = practice('add');
    check.textContent = t('checkSelection');
    find('preview-close').textContent = t('close');
    cancel.textContent = t('cancel');
  }
  translate();
  cancel.onclick = reset;
  dialog.oncancel = reset;
  open.onclick = () => {
    reset();
    const task = owner();
    if (!task?.current() || !current()) return;
    if (!items().length) {
      added.textContent = t('empty');
      return;
    }
    const token = generation;
    const valid = () => generation === token && task.current() && current() && dialog.open;
    const personalIds = (entries: TrainingSummary[]) =>
      new Set(entries.map((i) => i.id.toLowerCase()));
    let privateIds = personalIds(items());
    const existing = study.puzzleInventory(task.target.board);
    const available = remaining(existing);
    const selected = new Map<
      TrainingSummary,
      {
        fields: HTMLInputElement[];
        result?: TeachingResult;
        preview: HTMLButtonElement;
        note: HTMLElement;
      }
    >();
    let busy = false,
      pending = false,
      request = 0;
    let batch: Attachment[] = [];
    function render() {
      batch = [];
      let problem = '';
      for (const { fields, result, note } of selected.values()) {
        const [id = '', title = '', prompt = ''] = fields.map((input) => input.value.trim());
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || !title || !prompt) problem = t('publicFields');
        if (privateIds.has(id.toLowerCase())) problem = t('privateId');
        note.textContent = result
          ? result.kind === 'ready'
            ? practice('approved')
            : t(reasons[result.kind])
          : pending
            ? t('checking')
            : '';
        if (result?.kind !== 'ready' && !problem) problem = note.textContent || t('checkSelection');
        batch.push({
          id,
          text:
            result?.kind === 'ready' ? JSON.stringify({ ...result.puzzle, id, title, prompt }) : '',
        });
      }
      const free = remaining([...existing, ...batch]);
      if (free.duplicate) problem = practice('duplicate');
      if (free.full) problem = practice('full');
      status.textContent = [
        t('remaining') +
          ' ' +
          free.count +
          ' / ' +
          limits.puzzles +
          ' · ' +
          free.bytes.toLocaleString() +
          ' B',
        problem,
      ]
        .filter(Boolean)
        .join(' · ');
      apply.disabled = busy || pending || !!problem || !batch.length;
      check.disabled = busy || pending || !batch.length || batch.length > available.count;
      for (const draft of selected.values()) {
        draft.preview.hidden = draft.result?.kind !== 'ready';
        draft.preview.disabled = apply.disabled;
      }
    }
    function invalidate() {
      request++;
      worker?.terminate();
      worker = undefined;
      pending = false;
      for (const draft of selected.values()) delete draft.result;
      render();
    }
    check.onclick = async () => {
      if (!valid() || check.disabled) return;
      invalidate();
      const serial = request;
      const active = () => valid() && request === serial && pending;
      const entries = [...selected.keys()];
      pending = true;
      render();
      const finish = (results: TeachingResult[] = []) => {
        if (!active()) return;
        pending = false;
        worker?.terminate();
        worker = undefined;
        entries.forEach((entry, i) => {
          selected.get(entry)!.result = results[i] ?? { kind: 'failed' };
        });
        render();
      };
      try {
        const bundle = await teachingSelection(entries);
        if (!active()) return;
        worker = new Worker(new URL('./training-puzzle-worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = ({ data }: MessageEvent<TeachingResult[]>) => finish(data);
        worker.onerror = worker.onmessageerror = () => finish();
        worker.postMessage(bundle);
      } catch {
        finish();
      }
    };
    for (const [index, entry] of items().entries()) {
      const row = document.createElement('div'),
        label = document.createElement('label'),
        box = document.createElement('input'),
        details = document.createElement('div'),
        note = document.createElement('span');

      box.type = 'checkbox';
      label.append(
        box,
        ' ' + [entry.filename, '#' + entry.moveNumber, entry.tag].filter(Boolean).join(' · '),
      );
      row.append(label, details, note);
      picks.append(row);
      box.onchange = () => {
        details.replaceChildren();
        row.querySelector('button')?.remove();
        note.textContent = '';
        if (box.checked) {
          const fields = [
            'lesson-' + crypto.randomUUID().slice(0, 12),
            t('lessonTitle') + ' ' + (index + 1),
            practice('prompt'),
          ].map((value, i) => {
            const field = document.createElement('input'),
              caption = document.createElement('label');
            field.value = value;
            field.maxLength = [64, 256, 4096][i]!;
            caption.append(['ID', t('lessonTitle'), t('lessonPrompt')][i]!, field);
            field.oninput = render;
            details.append(caption);
            return field;
          });
          const preview = document.createElement('button');
          preview.type = 'button';
          preview.className = 'button';
          preview.textContent = featureText('course')('preview');
          preview.onclick = () => {
            if (!valid() || apply.disabled) return;
            const attachment = batch[[...selected.keys()].indexOf(entry)];
            if (!attachment) return;
            closePreview();
            try {
              find('preview-name').textContent = attachment.id + ' · ' + status.textContent;
              previewDialog.showModal();
              player = mountPuzzle(find('preview-board'), {
                definition: JSON.parse(attachment.text),
                locale: getUiLocale(),
              });
            } catch {
              closePreview();
              status.textContent = t('conversionFailed');
            }
          };
          row.append(preview);
          selected.set(entry, { fields, note, preview });
        } else selected.delete(entry);
        invalidate();
      };
    }
    apply.onclick = async () => {
      if (!valid() || apply.disabled || busy) return;
      busy = true;
      render();
      for (const input of picks.querySelectorAll('input')) input.disabled = true;
      status.textContent = t('checking');
      const submitted = batch;
      let collision = false,
        changed = false;
      const outcome = await study.addReviewPuzzles(
        task,
        submitted.map(({ text }) => text),
        async () => {
          if (!valid()) return false;
          const entries = await listTraining();
          if (!valid()) return false;
          privateIds = personalIds(entries);
          collision = submitted.some(({ id }) => privateIds.has(id.toLowerCase()));
          if (collision) return false;
          const latest = new Map(entries.map((entry) => [entry.id, entry.revision]));
          changed = [...selected.keys()].some((entry) => latest.get(entry.id) !== entry.revision);
          return valid() && !changed;
        },
      );
      if (!valid()) return;
      if (outcome === 'added') {
        reset();
        added.textContent = practice('added');
      } else {
        busy = false;
        if (changed) {
          invalidate();
          status.textContent = t('approvalChanged');
        } else {
          render();
          if (!collision) status.textContent = practice(outcome);
        }
        for (const input of picks.querySelectorAll('input')) input.disabled = false;
      }
    };
    dialog.showModal();
    render();
  };
  return { reset, translate };
}
