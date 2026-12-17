import type { AnalysisReview, AnalysisReviewMove } from '@0disoft/banora/analysis';
import { mountControlledBoard } from '@0disoft/banora/controlled-board';
import type { ControlledBoardView } from '@0disoft/banora/controlled-board';
import { pass, play } from '@0disoft/banora/core';
import type { Point, Position } from '@0disoft/banora/core';
import { createBoardLabels } from '@0disoft/banora/locale';
import { getUiLocale } from '../ui-language.js';
import type { StudioTabTask } from './workspace.js';
import type { mountReviewPractice } from './review-practice.js';

const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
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
    start.textContent = t('Practice mistakes', '실수 연습') + ' (' + size + ')';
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
    unfinished.nextElementSibling!.textContent = t('Unfinished only', '미완료만');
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
      (move.color === 'black' ? t('Black', '흑') : t('White', '백')) +
      ' · #' +
      move.moveNumber;
    status.textContent = t('Play one move or pass.', '한 수 두거나 패스하세요.');
    next.textContent = index + 1 === queue.length ? t('Finish', '마치기') : t('Next', '다음');
    draw(original, null);
  }
  const vertex = (point: Point | null) =>
    point
      ? ('ABCDEFGHJKLMNOPQRSTUVWXYZ'[point.x] ?? String(point.x + 1)) +
        String(original!.height - point.y)
      : t('Pass', '패스');
  function tryMove(point: Point | null) {
    if (!original || !task?.current() || shown || attempt !== undefined) return;
    const result = point ? play(original, point) : pass(original);
    if (!result.ok) {
      status.textContent = t('Illegal move. Try again.', '둘 수 없는 곳입니다. 다시 두세요.');
      return;
    }
    attempt = point;
    draw(result.position, point);
    status.textContent = t('Your move', '내 수') + ' · ' + vertex(point);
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
      find('close').textContent = t('Close', '닫기');
      retry.textContent = t('Retry', '다시 두기');
      skip.textContent = t('Pass', '패스');
      reveal.textContent = t('Show recommendation', '추천수 보기');
      draft.textContent = t('Queue draft', '초안에 담기');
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
        status.textContent = t('Recommendation unavailable.', '추천수를 표시할 수 없습니다.');
        return;
      }
      shown = true;
      completed.add(move.positionIndex!);
      draw(result.position, point);
      status.textContent =
        t('Your move', '내 수') +
        ' ' +
        vertex(attempt) +
        ' · ' +
        t('Recommendation', '추천수') +
        ' ' +
        vertex(point);
    },
    listener,
  );
  draft.addEventListener(
    'click',
    () => {
      if (shown && task?.current() && queue[index]) {
        practice.queue(queue[index]!);
        draft.disabled = true;
        status.textContent += ' · ' + t('Draft queued', '초안에 담았습니다');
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
