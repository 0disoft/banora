import type { AnalysisReview, AnalysisReviewMove } from '@0disoft/banora/analysis';
import { mountControlledBoard } from '@0disoft/banora/controlled-board';
import type { ControlledBoardView } from '@0disoft/banora/controlled-board';
import { pass, play } from '@0disoft/banora/core';
import type { Point, Position } from '@0disoft/banora/core';
import { createBoardLabels } from '@0disoft/banora/locale';
import { featureText, getUiLocale } from '../ui-language.js';
import type { StudioTabTask } from './workspace.js';
import type { mountReviewPractice } from './review-practice.js';

const t = featureText('drill');
export function mountReviewDrill(
  host: HTMLElement,
  practice: ReturnType<typeof mountReviewPractice>,
  signal: AbortSignal,
) {
  host.innerHTML = `<div class="review-actions">
 <button class="button" type="button" id="review-drill-start"></button>
 <label><input id="review-drill-unfinished" type="checkbox"> <span></span></label></div>
 <dialog id="review-drill-dialog" aria-labelledby="review-drill-title">
 <div class="review-heading"><h3 id="review-drill-title"></h3><button type="button" class="button" id="review-drill-close"></button></div>
 <div id="review-drill-board"></div><p role="status" id="review-drill-status"></p>
 <div class="review-actions">${['pass', 'retry', 'reveal', 'draft', 'next'].map((id) => '<button type="button" class="button" id="review-drill-' + id + '"></button>').join('')}</div></dialog>`;
  const find = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
    host.querySelector<T>('#review-drill-' + id)!;
  const dialog = find<HTMLDialogElement>('dialog'),
    unfinished = find<HTMLInputElement>('unfinished');
  const start = find('start'),
    retry = find('retry'),
    reveal = find('reveal'),
    skip = find('pass'),
    draft = find('draft'),
    next = find('next');
  const status = find<HTMLElement>('status'),
    boardHost = find<HTMLElement>('board');
  let source: AnalysisReview | undefined,
    task: StudioTabTask | undefined,
    board: ControlledBoardView | undefined;
  let available: readonly AnalysisReviewMove[] = [],
    queue: AnalysisReviewMove[] = [];
  const completed = new Set<number>();
  let index = 0,
    busy = false,
    original: Position | undefined,
    attempt: Point | null | undefined,
    shown = false;
  const eligible = () =>
    available.filter(
      (move) =>
        move.alternative?.length && (!unfinished.checked || !completed.has(move.positionIndex!)),
    );
  function count() {
    const size = eligible().length;
    start.disabled = busy || !size;
    start.textContent = t('title') + ' (' + size + ')';
  }
  function close() {
    if (dialog.open) dialog.close();
    board?.dispose();
    board = undefined;
    original = undefined;
    queue = [];
    count();
  }
  function update(
    review: AnalysisReview | undefined,
    owner: StudioTabTask | undefined,
    moves: readonly AnalysisReviewMove[],
    blocked: boolean,
  ) {
    if (source !== review || task !== owner) {
      completed.clear();
      close();
    }
    source = review;
    task = owner;
    available = moves;
    busy = blocked;
    unfinished.nextElementSibling!.textContent = t('unfinished');
    count();
  }
  function draw(position: Position, lastMove: Point | null) {
    const state = {
      key: index + '/' + (shown ? 'solution' : attempt === undefined ? 'start' : 'trial'),
      width: position.width,
      height: position.height,
      stones: position.board,
      toPlay: position.toPlay,
      moveNumber: position.moveNumber,
      captures: position.captures,
      lastMove,
    };
    const readOnly = shown || attempt !== undefined;
    if (board) board.update({ state, readOnly });
    else
      board = mountControlledBoard(boardHost, {
        state,
        readOnly,
        coordinates: true,
        labels: createBoardLabels({ locale: getUiLocale() }),
        onIntent(intent) {
          if (intent.type === 'point') tryMove(intent.point);
        },
      });
    skip.disabled = readOnly;
    retry.disabled = !readOnly;
    reveal.disabled = shown || attempt === undefined;
    draft.disabled = !shown || !practice.canQueue(queue[index]!);
    next.disabled = !shown;
  }
  function begin() {
    const move = queue[index];
    const row = move && source?.rows[move.positionIndex!];
    original =
      row && task?.current()
        ? task.target.board.controller.inspectNode(row.nodeId)?.position
        : undefined;
    if (!move || !original || move.color !== original.toPlay) {
      close();
      return;
    }
    shown = false;
    attempt = undefined;
    find<HTMLElement>('title').textContent =
      index +
      1 +
      ' / ' +
      queue.length +
      ' · ' +
      (move.color === 'black' ? t('black') : t('white')) +
      ' · #' +
      move.moveNumber;
    status.textContent = t('prompt');
    next.textContent = index + 1 === queue.length ? t('finish') : t('next');
    draw(original, null);
  }
  const vertex = (point: Point | null) =>
    point
      ? ('ABCDEFGHJKLMNOPQRSTUVWXYZ'[point.x] ?? String(point.x + 1)) +
        String(original!.height - point.y)
      : t('pass');
  function tryMove(point: Point | null) {
    if (!original || !task?.current() || shown || attempt !== undefined) return;
    const result = point ? play(original, point) : pass(original);
    if (!result.ok) {
      status.textContent = t('illegal');
      return;
    }
    attempt = point;
    draw(result.position, point);
    status.textContent = t('yourMove') + ' · ' + vertex(point);
  }
  const listener = { signal };
  unfinished.addEventListener('change', count, listener);
  start.addEventListener(
    'click',
    () => {
      if (!task?.current() || busy) return;
      queue = eligible();
      index = 0;
      if (!queue.length) return;
      find('close').textContent = t('close');
      retry.textContent = t('retry');
      skip.textContent = t('pass');
      reveal.textContent = t('reveal');
      draft.textContent = t('queue');
      dialog.showModal();
      begin();
    },
    listener,
  );
  skip.addEventListener('click', () => tryMove(null), listener);
  retry.addEventListener('click', begin, listener);
  reveal.addEventListener(
    'click',
    () => {
      const move = queue[index],
        point = move?.alternative?.[0];
      if (!original || !task?.current() || point === undefined || attempt === undefined || !move)
        return;
      const result = point ? play(original, point) : pass(original);
      if (!result.ok) {
        status.textContent = t('unavailable');
        return;
      }
      shown = true;
      completed.add(move.positionIndex!);
      draw(result.position, point);
      status.textContent =
        t('yourMove') + ' ' + vertex(attempt) + ' · ' + t('recommendation') + ' ' + vertex(point);
    },
    listener,
  );
  draft.addEventListener(
    'click',
    () => {
      if (shown && task?.current() && queue[index]) {
        practice.queue(queue[index]!);
        draft.disabled = true;
        status.textContent += ' · ' + t('queued');
      }
    },
    listener,
  );
  next.addEventListener(
    'click',
    () => {
      index++;
      begin();
    },
    listener,
  );
  find('close').addEventListener('click', close, listener);
  dialog.addEventListener('cancel', close, listener);
  signal.addEventListener('abort', close, { once: true });
  return { update, close };
}
