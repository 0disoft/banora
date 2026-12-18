import type { AnalysisReview, AnalysisReviewMove } from '@0disoft/banora/analysis';
import type { Point } from '@0disoft/banora/core';
import { STUDY_PROJECT_LIMITS } from '@0disoft/banora/study-project';
import { featureText } from '../ui-language.js';
import type { ReviewPuzzleAuthoring } from './puzzle-author-controls.js';
import type { StudioBoard, StudioTabTask, StudioWorkspace } from './workspace.js';

type Outcome = 'added' | 'duplicate' | 'full' | 'invalid';
interface Draft {
  readonly move: AnalysisReviewMove;
  id?: string;
  approved?: string;
}

const t = featureText('practice');

export function mountReviewPractice(
  host: HTMLElement,
  workspace: StudioWorkspace,
  study: {
    hasPuzzle(board: StudioBoard, id: string): boolean;
    addReviewPuzzles(task: StudioTabTask, texts: readonly string[]): Promise<Outcome>;
  },
  author: (pv: readonly (Point | null)[], queued: ReviewPuzzleAuthoring) => void,
  select: (index: number) => void,
  refresh: () => void,
  signal: AbortSignal,
) {
  host.innerHTML = `<h3 id="review-practice-title"></h3><ol id="review-practice-list"></ol>
    <button type="button" class="button" id="review-practice-add"></button>
    <p id="review-practice-status" role="status"></p>`;
  const find = <T extends HTMLElement>(name: string) =>
    host.querySelector<T>(`#review-practice-${name}`)!;
  const list = find('list');
  const add = find<HTMLButtonElement>('add');
  const drafts = new Map<number, Draft>();
  const editKind = Symbol(),
    submitKind = Symbol();
  let review: AnalysisReview | undefined;
  let owner: StudioTabTask | undefined;
  let editing: StudioTabTask | undefined;
  let submitting: StudioTabTask | undefined;
  let notice: Outcome | undefined;
  const existing = (draft: Draft) =>
    !!(draft.id && owner?.current() && study.hasPuzzle(owner.target.board, draft.id));
  const caption = (move: AnalysisReviewMove) => `${t(move.color)} · ${move.moveNumber}`;
  const ready = () => [...drafts.values()].filter((draft) => draft.approved && !existing(draft));
  const button = (action: 'edit' | 'remove', index: number) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'button';
    item.dataset[action] = String(index);
    item.textContent = t(action);
    item.disabled = !!submitting;
    return item;
  };
  function render() {
    host.hidden = !drafts.size;
    find('title').textContent = t('title');
    add.textContent = t('add');
    add.disabled = !ready().length || !!submitting;
    find('status').textContent = notice ? t(notice) : '';
    list.replaceChildren(
      ...Array.from(drafts, ([index, draft]) => {
        const item = document.createElement('li');
        const stored = existing(draft);
        item.textContent =
          caption(draft.move) +
          (stored ? ' · ' + t('existing') : draft.approved ? ' · ' + t('approved') : '');
        if (!stored) item.append(' ', button('edit', index));
        item.append(' ', button('remove', index));
        return item;
      }),
    );
  }
  function reset() {
    editing?.cancel();
    submitting?.cancel();
    editing = submitting = undefined;
    drafts.clear();
    review = undefined;
    owner = undefined;
    notice = undefined;
    render();
  }
  function update(next: AnalysisReview | undefined, task: StudioTabTask | undefined) {
    if (review !== next || owner !== task) {
      reset();
      review = next;
      owner = task;
    }
    render();
  }
  function syncCheckbox(input: HTMLInputElement) {
    const index = Number(input.dataset.practiceIndex);
    input.checked = drafts.has(index);
    input.disabled =
      !!submitting || (!input.checked && drafts.size >= STUDY_PROJECT_LIMITS.puzzles);
  }
  function canQueue(move: AnalysisReviewMove) {
    return (
      !submitting && !drafts.has(move.positionIndex!) && drafts.size < STUDY_PROJECT_LIMITS.puzzles
    );
  }
  function toggle(move: AnalysisReviewMove, checked: boolean) {
    const index = move.positionIndex!;
    const source = review;
    if (!owner?.current() || !source || submitting) return;
    notice = undefined;
    if (!checked) drafts.delete(index);
    else if (canQueue(move)) {
      const draft: Draft = { move };
      drafts.set(index, draft);
      void source.practiceId(index).then(
        (id) => {
          if (owner?.current() && review === source && drafts.get(index) === draft) {
            draft.id = id;
            render();
          }
        },
        () => {},
      );
    }
    refresh();
  }
  function checkbox(move: AnalysisReviewMove): HTMLInputElement {
    const input = document.createElement('input');
    const index = move.positionIndex!;
    input.type = 'checkbox';
    input.dataset.practiceIndex = String(index);
    syncCheckbox(input);
    input.setAttribute('aria-label', t('check') + ' · ' + caption(move));
    input.addEventListener('change', () => {
      toggle(move, input.checked);
    });
    return input;
  }
  list.addEventListener(
    'click',
    async ({ target }) => {
      if (!(target instanceof HTMLButtonElement) || !owner?.current() || submitting || !review)
        return;
      if (target.dataset.remove !== undefined) {
        drafts.delete(Number(target.dataset.remove));
        refresh();
        return;
      }
      const index = Number(target.dataset.edit);
      const draft = drafts.get(index);
      const source = review;
      if (!draft?.move.alternative?.length) return;
      const task = workspace.beginTask(editKind);
      editing = task;
      const current = () => task.current() && review === source && drafts.get(index) === draft;
      const finish = () => {
        task.finish();
        if (editing === task) editing = undefined;
      };
      let authoring = false;
      try {
        draft.id ??= await source.practiceId(index);
        if (!current()) return;
        if (existing(draft)) {
          render();
          return;
        }
        select(index);
        if (
          !current() ||
          task.target.board.controller.getState().node.id !== source.rows[index]?.nodeId
        )
          return;
        author(draft.move.alternative, {
          id: draft.id,
          title: caption(draft.move),
          prompt: t('prompt'),
          current,
          signal: task.signal,
          finish,
          approve: (json) => {
            if (!current()) return false;
            draft.approved = json;
            render();
            return true;
          },
        });
        authoring = true;
      } catch {
        if (current()) {
          notice = 'invalid';
          render();
        }
      } finally {
        if (!authoring) finish();
      }
    },
    { signal },
  );
  add.addEventListener(
    'click',
    async () => {
      const source = review;
      const entries = ready();
      if (!owner?.current() || submitting || !entries.length) return;
      const task = workspace.beginTask(submitKind);
      submitting = task;
      refresh();
      try {
        const result = await study.addReviewPuzzles(
          task,
          entries.map(({ approved }) => approved!),
        );
        if (task.current() && review === source) notice = result;
      } finally {
        task.finish();
        if (submitting === task) {
          submitting = undefined;
          refresh();
        }
      }
    },
    { signal },
  );
  return {
    checkbox,
    syncCheckbox,
    canQueue,
    queue: (move: AnalysisReviewMove) => toggle(move, true),
    update,
    reset,
  };
}
