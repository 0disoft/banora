import { STUDY_PROJECT_LIMITS as limits } from '@0disoft/banora/study-project';
import { featureText } from '../ui-language.js';
import { listTraining, selectedTraining } from './training-store.js';
import type { TrainingSummary } from './training-store.js';
import type { LessonPuzzle } from './training-puzzle.js';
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
 <div class="review-actions"><button type="button" class="button" id="training-attach"></button>
 <button type="button" class="button" id="training-exit"></button></div></dialog>`;
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>('#training-' + id)!;
  const open = find('teach'),
    dialog = find<HTMLDialogElement>('lessons'),
    picks = find('picks'),
    apply = find<HTMLButtonElement>('attach'),
    cancel = find('exit'),
    status = find('capacity'),
    added = find('added');
  let generation = 0,
    worker: Worker | undefined;
  function reset() {
    generation++;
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
      { fields: HTMLInputElement[]; failed?: boolean; result?: LessonPuzzle | null }
    >();
    let pending: TrainingSummary | undefined,
      busy = false;
    let batch: Attachment[] = [];
    function render() {
      batch = [];
      let problem = '';
      for (const { fields, result, failed } of selected.values()) {
        const [id = '', title = '', prompt = ''] = fields.map((input) => input.value.trim());
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || !title || !prompt) problem = t('publicFields');
        if (privateIds.has(id.toLowerCase())) problem = t('privateId');
        if (!result && !problem)
          problem = failed ? t('error') : result === null ? t('historyBlocked') : t('checking');
        batch.push({ id, text: result ? JSON.stringify({ ...result, id, title, prompt }) : '' });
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
      apply.disabled = busy || !!problem || !batch.length;
    }
    const notes = new Map<TrainingSummary, HTMLElement>();
    function processNext() {
      if (!valid() || pending || selected.size > available.count) return;
      const next = [...selected].find(([, value]) => value.result === undefined);
      if (!next) return;
      const [entry, draft] = next;
      pending = entry;
      const finish = (result: LessonPuzzle | null, failed = false) => {
        if (!valid()) return;
        pending = undefined;
        if (selected.get(entry) === draft) {
          draft.failed = failed;
          draft.result = result;
          notes.get(entry)!.textContent = result
            ? practice('approved')
            : failed
              ? t('error')
              : t('historyBlocked');
          render();
        }
        processNext();
      };
      void selectedTraining([entry])
        .then((bundle) => {
          if (!valid()) return;
          worker ??= new Worker(new URL('./training-puzzle-worker.ts', import.meta.url), {
            type: 'module',
          });
          worker.onmessage = ({ data }: MessageEvent<LessonPuzzle | null | false>) =>
            data === false ? finish(null, true) : finish(data);
          worker.onerror = worker.onmessageerror = () => {
            worker?.terminate();
            worker = undefined;
            finish(null, true);
          };
          worker.postMessage(bundle);
        })
        .catch(() => finish(null, true));
    }
    for (const [index, entry] of items().entries()) {
      const row = document.createElement('div'),
        label = document.createElement('label'),
        box = document.createElement('input'),
        details = document.createElement('div'),
        note = document.createElement('span');
      notes.set(entry, note);
      box.type = 'checkbox';
      label.append(
        box,
        ' ' + [entry.filename, '#' + entry.moveNumber, entry.tag].filter(Boolean).join(' · '),
      );
      row.append(label, details, note);
      picks.append(row);
      box.onchange = () => {
        details.replaceChildren();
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
          selected.set(entry, { fields });
          note.textContent = t('checking');
        } else selected.delete(entry);
        processNext();
        render();
      };
    }
    apply.onclick = async () => {
      if (!valid() || apply.disabled || busy) return;
      busy = true;
      apply.disabled = true;
      for (const input of picks.querySelectorAll('input')) input.disabled = true;
      status.textContent = t('checking');
      const submitted = batch;
      let collision = false;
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
          return (
            valid() &&
            [...selected.keys()].every((entry) => latest.get(entry.id) === entry.revision)
          );
        },
      );
      if (!valid()) return;
      if (outcome === 'added') {
        reset();
        added.textContent = practice('added');
      } else {
        busy = false;
        if (collision) render();
        else status.textContent = practice(outcome);
        for (const input of picks.querySelectorAll('input')) input.disabled = false;
      }
    };
    dialog.showModal();
    render();
  };
  return { reset, translate };
}
