import {
  AnalysisReview,
  ANALYSIS_REVIEW_LIMITS,
  ANALYSIS_REVIEW_MEASUREMENT_LIMITS,
} from '@0disoft/banora/analysis';
import type {
  AnalysisReviewMeasurement,
  AnalysisReviewPosition,
  AnalysisSettings,
} from '@0disoft/banora/analysis';
import { mountAnalysis } from '@0disoft/banora/analysis-view';
import type { AnalysisView } from '@0disoft/banora/analysis-view';
import { RecordController } from '@0disoft/banora/controller';
import type { RecordCheckpointPreview } from '@0disoft/banora/controller';
import type { Point } from '@0disoft/banora/core';
import { getRuleProfile } from '@0disoft/banora/rules';
import { getUiLocale, setUiText, subscribeUiLanguage } from '../ui-language.js';
import type { StudioKataGoConnection } from './katago-connection.js';
import type { KataGoDiagnostic } from './katago-diagnostics.js';
import {
  formatKataGoDiagnostic,
  formatKataGoProfile,
  kataGoDiagnostics,
} from './katago-diagnostics.js';
import type { StudioBoard, StudioTabTask, StudioWorkspace } from './workspace.js';
import { ReviewJournal } from './review-journal.js';
import type { ReviewLease } from './review-journal.js';
import { DraftError } from './draft-store.js';
import type { ReviewJobEntry } from './draft-store.js';
import { mountReviewPractice } from './review-practice.js';
import type { ReviewPuzzleAuthoring } from './puzzle-author-controls.js';
import './game-review.css';

const text = {
  title: ['Review game', '대국 복기'],
  help: [
    'Review follows the selected variation, then its first-child continuation. With autosave on, this browser keeps up to four local reviews.',
    '선택한 분기까지 따라간 뒤 첫 번째 가지를 이어서 복기합니다. 자동 저장이 켜져 있으면 이 브라우저에 복기를 최대 네 건 보관합니다.',
  ],
  run: ['Analyze / retry unfinished', '분석 / 미완료 다시 시도'],
  cancel: ['Cancel analysis', '분석 취소'],
  reset: ['Review current branch', '현재 분기로 새 복기'],
  save: ['Download review', '복기 파일 다운로드'],
  open: ['Open review file', '복기 파일 열기'],
  pin: ['Add position to study', '국면을 학습 프로젝트에 추가'],
  attach: ['Attach review to study', '복기를 학습 프로젝트에 첨부'],
  close: ['Close', '닫기'],
  restore: ['Restore local review', '로컬 복기 복원'],
  savedReviews: ['Saved local reviews', '저장된 로컬 복기'],
  recent: ['Most recent review', '가장 최근 복기'],
  remove: ['Delete recovery copy', '복구본 삭제'],
  confirmRemove: ['Delete this local review recovery copy?', '이 로컬 복기 복구본을 삭제할까요?'],
  removed: ['Local review recovery copy deleted.', '로컬 복기 복구본을 삭제했습니다.'],
  game: ['Game', '대국'],
  full: [
    'Local review storage is full or this review exceeds its size limit. Download the current review or delete an older recovery copy.',
    '로컬 복기 보관함이 가득 찼거나 복기가 용량 한도를 초과했습니다. 현재 복기를 다운로드하거나 이전 복구본을 삭제하세요.',
  ],
  restored: [
    'Local review restored. Resume unfinished positions when ready.',
    '로컬 복기를 복원했습니다. 미완료 국면을 이어서 분석할 수 있습니다.',
  ],
  missing: ['No saved local review.', '저장된 로컬 복기가 없습니다.'],
  saved: ['Review progress saved on this browser.', '이 브라우저에 복기 진행 상황을 저장했습니다.'],
  saving: ['Saving review progress…', '복기 진행 상황을 저장하는 중…'],
  conflict: [
    'Another window updated the saved review. Restore it to continue saving.',
    '다른 창에서 저장된 복기를 갱신했습니다. 복원한 뒤 다시 저장할 수 있습니다.',
  ],
  failed: [
    'Review progress could not be saved on this browser.',
    '이 브라우저에 복기 진행 상황을 저장할 수 없습니다.',
  ],
  interrupted: [
    'The engine stopped. Completed results are available.',
    '엔진이 중단되었습니다. 완료한 국면은 계속 볼 수 있습니다.',
  ],
  probe: kataGoDiagnostics.probe,
  disconnect: ['Disconnect KataGo', 'KataGo 연결 끊기'],
  position: ['Review position', '복기 국면'],
  win: ['Black win probability', '흑 승률'],
  lead: ['Black score lead', '흑 점수 차'],
  changes: ['Mistakes by score loss', '손실이 큰 실수'],
  color: ['Player', '선수'],
  both: ['Both players', '전체'],
  black: ['Black', '흑'],
  white: ['White', '백'],
  loss: ['Minimum score loss', '최소 집 손실'],
  unscored: ['Loss unavailable', '손실 미산출'],
  'candidate-missing': ['Recorded move absent from candidates', '실제 착수가 후보에 없음'],
  unsupportedPosition: ['Unsupported position', '지원하지 않는 국면'],
  pendingLoss: ['Analysis incomplete', '분석 미완료'],
  measure: ['Remeasure selected move', '선택한 수 다시 측정'],
  measureVisits: ['visits per move', '착수당 탐색 횟수'],
  measured: ['Restricted KataGo estimate', '착수를 제한한 KataGo 추정치'],
  measuring: ['Evaluating the actual and reference moves…', '실제 착수와 기준 후보를 평가하는 중…'],
  measureFailed: [
    'Could not verify the restricted estimate with the original engine.',
    '원래 엔진으로 제한 탐색 추정치를 검증하지 못했습니다.',
  ],
  saveMeasures: ['Download estimates', '재측정 파일 다운로드'],
  openMeasures: ['Open estimates', '재측정 파일 열기'],
  estimatesOpened: ['Matching estimates loaded.', '이 복기와 일치하는 재측정 결과를 열었습니다.'],
  invalidMeasures: [
    'The estimates do not match this review.',
    '재측정 파일이 이 복기와 일치하지 않습니다.',
  ],
  author: ['Create practice draft', '연습 퍼즐 초안 만들기'],
  connecting: ['Connecting to local KataGo…', '로컬 KataGo에 연결 중…'],
  analyzing: ['Waiting for an engine result…', '엔진의 첫 결과를 기다리는 중…'],
  running: ['Analyzing positions…', '국면 분석 중…'],
  complete: ['Review complete.', '복기가 완료되었습니다.'],
  incomplete: [
    'Some positions failed. Retry unfinished positions.',
    '실패한 국면이 있습니다. 미완료 국면만 다시 시도할 수 있습니다.',
  ],
  cancelled: [
    'Analysis cancelled. Completed positions are available.',
    '분석이 취소되었습니다. 완료한 국면은 계속 볼 수 있습니다.',
  ],
  unavailable: kataGoDiagnostics.launcher,
  mismatch: [
    'The engine, model, or configuration differs from the saved review.',
    '저장한 복기와 엔진·모델·설정이 다릅니다.',
  ],
  budget: [
    'This review exceeds the local launcher’s 256-visit limit.',
    '이 복기의 탐색 예산은 로컬 실행기의 256회 한도를 초과합니다.',
  ],
  invalid: [
    'The review file is invalid or the current SGF does not match.',
    '복기 파일이 올바르지 않거나 현재 SGF와 일치하지 않습니다.',
  ],
  oversized: [
    'This branch exceeds the 512-position review limit.',
    '이 분기는 복기 한도인 512국면을 초과합니다.',
  ],
  filesaved: ['Review download started.', '복기 파일 다운로드를 시작했습니다.'],
  loaded: ['Saved review opened.', '저장한 복기를 열었습니다.'],
  unverified: [
    'The engine identity is unavailable. Results can be used in this session.',
    '엔진 출처를 확인할 수 없습니다. 이 세션에서 결과를 볼 수 있습니다.',
  ],
  saveError: ['Could not save the review file.', '복기 파일을 저장할 수 없습니다.'],
  gap: ['Unavailable context', '분석할 수 없는 국면'],
  error: ['Failed', '실패'],
  queued: ['Pending', '대기'],
  working: ['Analyzing', '분석 중'],
  ready: ['Ready', '완료'],
} as const;
type Label = keyof typeof text;
const label = (key: Label) => text[key][getUiLocale() === 'ko' ? 1 : 0];
const moveUnavailableLabel = {
  incomplete: 'pendingLoss',
  'candidate-missing': 'candidate-missing',
  unsupported: 'unsupportedPosition',
} as const;
const ns = 'http://www.w3.org/2000/svg';

function settingsFor(controller: RecordController) {
  const { rules } = controller.getState().position;
  return {
    scoring: getRuleProfile(
      rules.passStones
        ? 'aga-area'
        : rules.suicide === 'allow'
          ? 'tromp-taylor'
          : 'japanese-territory',
    ).scoring,
  };
}

function renderGraph(
  svg: SVGSVGElement,
  rows: readonly AnalysisReviewPosition[],
  metric: 'winProbabilityBlack' | 'scoreLeadBlack',
  selected: number,
): void {
  const yLimit =
    metric === 'winProbabilityBlack'
      ? 1
      : Math.max(1, ...rows.map((row) => Math.abs(row.result?.root.scoreLeadBlack ?? 0)));
  const xStep = 340 / Math.max(rows.length - 1, 1);
  const baseline = document.createElementNS(ns, 'line');
  baseline.setAttribute('x1', '8');
  baseline.setAttribute('x2', '348');
  baseline.setAttribute('y1', '42');
  baseline.setAttribute('y2', '42');
  baseline.setAttribute('class', 'review-guide');
  const line = document.createElementNS(ns, 'path');
  const marks: SVGCircleElement[] = [];
  let continuous = false;
  let path = '';
  for (const [index, row] of rows.entries()) {
    const value = row.result?.root[metric];
    if (row.breakBefore || value === undefined) continuous = false;
    if (value === undefined) continue;
    const x = 8 + index * xStep;
    const y = (metric === 'winProbabilityBlack' ? 1 - value : (1 - value / yLimit) / 2) * 68 + 8;
    path += `${continuous ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
    continuous = true;
    const mark = document.createElementNS(ns, 'circle');
    mark.setAttribute('cx', String(x));
    mark.setAttribute('cy', String(y));
    mark.setAttribute('r', index === selected ? '4' : '3');
    mark.dataset.index = String(index);
    const title = document.createElementNS(ns, 'title');
    title.textContent = `${label('position')} ${index + 1} · ${metric === 'winProbabilityBlack' ? (100 * value).toFixed(1) + '%' : value.toFixed(1)}`;
    mark.append(title);
    marks.push(mark);
  }
  line.setAttribute('d', path);
  svg.replaceChildren(baseline, line, ...marks);
}

export function mountGameReview(
  panel: HTMLElement,
  workspace: StudioWorkspace,
  local: StudioKataGoConnection,
  study: {
    addPosition(board: StudioBoard, nodeId: string): void;
    attachReview(board: StudioBoard, settings: AnalysisSettings, save: () => Promise<string>): void;
    hasPuzzle(board: StudioBoard, id: string): boolean;
    addReviewPuzzles(
      task: StudioTabTask,
      texts: readonly string[],
    ): Promise<'added' | 'duplicate' | 'full' | 'invalid'>;
  },
  options: {
    autosave(): boolean;
    replace(
      preview: RecordCheckpointPreview,
      filename: string,
      task: StudioTabTask,
      restored: () => void,
    ): Promise<void>;
    author(pv: readonly (Point | null)[], queued?: ReviewPuzzleAuthoring): void;
  },
) {
  panel.innerHTML = `<div class="review-heading"><h2 id="review-title" tabindex="-1" data-review="title"></h2>
    <button type="button" class="button" id="review-close" data-review="close"></button></div>
    <p data-review="help"></p>
    <div class="review-actions">
      <button type="button" class="button primary" id="review-run" data-review="run"></button>
      <button type="button" class="button" id="review-cancel" data-review="cancel"></button>
      <button type="button" class="button" id="review-reset" data-review="reset"></button>
      <button type="button" class="button" id="review-disconnect" data-review="disconnect"></button>
      <button type="button" class="button" id="review-save" data-review="save"></button>
      <button type="button" class="button" id="review-attach" data-review="attach"></button>
      <button type="button" class="button" id="review-open-file" data-review="open"></button>
      <button type="button" class="button" id="review-probe" data-review="probe"></button>
      <input type="file" id="review-file" accept="application/json,.json" hidden>
    </div>
    <div class="review-actions">
      <label><span data-review="savedReviews"></span> <select id="review-saved-jobs"></select></label>
      <button type="button" class="button" id="review-restore" data-review="restore"></button>
      <button type="button" class="button" id="review-remove" data-review="remove"></button>
    </div>
    <div class="review-progress"><progress id="review-progress" aria-labelledby="review-title" hidden></progress>
      <span id="review-count"></span></div>
    <p id="review-engine-profile" hidden></p><p id="review-status" role="status"></p>
    <p id="review-storage-status" role="status"></p>
    <div id="review-timeline" hidden>
      <div class="review-plots">
        <figure><figcaption data-review="win"></figcaption><svg viewBox="0 0 356 84" id="review-win" aria-hidden="true"></svg></figure>
        <figure><figcaption data-review="lead"></figcaption><svg viewBox="0 0 356 84" id="review-lead" aria-hidden="true"></svg></figure>
      </div>
      <label><span data-review="position"></span> <select id="review-position"></select></label>
      <button type="button" class="button" id="review-pin" data-review="pin"></button>
      <p id="review-metrics"></p>
      <h3 data-review="changes"></h3>
      <div class="review-actions">
        <label><span data-review="color"></span>
          <select id="review-color"><option value="both" data-review="both"></option><option value="black" data-review="black"></option><option value="white" data-review="white"></option></select>
        </label>
        <label><span data-review="loss"></span> <input type="number" id="review-loss" min="0" step="0.1" value="1"></label>
      </div>
      <ol id="review-changes"></ol>
      <p id="review-unscored"></p>
      <button id="review-author" class="button" type="button" data-review="author"></button>
      <div id="review-practice" hidden></div>
      <p id="review-selected-loss" role="status"></p>
      <div id="review-measurements" class="review-actions" hidden>
        <button id="review-measure" class="button" type="button" data-review="measure"></button>
        <button id="review-measures-save" class="button" type="button" data-review="saveMeasures"></button>
        <button id="review-measures-open" class="button" type="button" data-review="openMeasures"></button>
        <input id="review-measures-file" type="file" accept="application/json,.json" hidden>
      </div>
    </div>
    <div id="review-detail" hidden></div>`;
  const find = <T extends Element = HTMLElement>(id: string) => panel.querySelector<T>(`#${id}`)!;
  const opener = document.querySelector<HTMLButtonElement>('#review-open')!;
  const abort = new AbortController();
  const listener = { signal: abort.signal };
  const connectNotice = find('review-status');
  const choices = find<HTMLSelectElement>('review-position');
  const detail = find('review-detail');
  const progress = find<HTMLProgressElement>('review-progress');
  const colorFilter = find<HTMLSelectElement>('review-color');
  const lossInput = find<HTMLInputElement>('review-loss');
  const savedJobs = find<HTMLSelectElement>('review-saved-jobs');
  const charts = [find<SVGSVGElement>('review-win'), find<SVGSVGElement>('review-lead')] as const;
  let owner: StudioTabTask | undefined;
  let work: StudioTabTask | undefined;
  let fileWork: StudioTabTask | undefined;
  let review: AnalysisReview | undefined;
  let settings: AnalysisSettings | undefined;
  let view: AnalysisView | undefined;
  let selected = -1;
  let frame = 0;
  type ReviewNotice = Label | { diagnostic: KataGoDiagnostic };
  let notice: ReviewNotice | undefined;
  let lease: ReviewLease | undefined;
  let storageNotice: Label | undefined;
  let jobs: readonly ReviewJobEntry[] = [];
  let measuredReview: AnalysisReview | undefined;
  const measurements = new Map<number, AnalysisReviewMeasurement>();
  const practice = mountReviewPractice(
    find('review-practice'),
    workspace,
    study,
    options.author,
    select,
    render,
    abort.signal,
  );
  const journal = new ReviewJournal((saved, message) => {
    if (lease === saved && owner?.current() && options.autosave()) {
      announceStorage(message);
      if (message === 'saved' || message === 'conflict') void refreshJobs();
    }
  });

  function renderJobs() {
    const previous = savedJobs.value;
    const time = new Intl.DateTimeFormat(getUiLocale(), {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    savedJobs.replaceChildren(
      new Option(label('recent'), ''),
      ...jobs.map(
        (job) =>
          new Option(
            [
              job.filename,
              job.game && label('game') + ' ' + job.game,
              job.updatedAt && time.format(job.updatedAt),
            ]
              .filter(Boolean)
              .join(' · '),
            job.id,
          ),
      ),
    );
    if (jobs.some(({ id }) => id === previous)) savedJobs.value = previous;
    savedJobs.disabled = Boolean(work || fileWork);
    find<HTMLButtonElement>('review-remove').disabled =
      !savedJobs.value || Boolean(work || fileWork);
  }

  async function refreshJobs() {
    const task = owner;
    try {
      const entries = await journal.list();
      if (owner !== task || !task?.current()) return;
      jobs = entries;
      renderJobs();
    } catch {
      if (owner === task && task?.current()) announceStorage('failed');
    }
  }

  function announceStorage(message?: Label) {
    storageNotice = message;
    find('review-storage-status').textContent = message ? label(message) : '';
  }
  function announce(message?: ReviewNotice) {
    notice = message;
    connectNotice.textContent = !message
      ? ''
      : typeof message === 'string'
        ? label(message)
        : formatKataGoDiagnostic(message.diagnostic);
  }
  function render() {
    practice.update(review, owner);
    if (measuredReview !== review) {
      measuredReview = review;
      measurements.clear();
    }
    const rows = review?.rows ?? [];
    const moves = review?.moves ?? [];
    const byIndex = new Map(moves.map((move) => [move.positionIndex, move]));
    const reasonLabel = (reason: keyof typeof moveUnavailableLabel) =>
      label(moveUnavailableLabel[reason]);
    const ready = rows.filter((row) => row.status === 'ready').length;
    const failed = rows.filter((row) => row.status === 'error' || row.status === 'gap').length;
    find<HTMLButtonElement>('review-run').disabled =
      Boolean(work || fileWork) ||
      Boolean(
        rows.length && ready + rows.filter((row) => row.status === 'gap').length === rows.length,
      );
    find<HTMLButtonElement>('review-cancel').disabled = !work;
    find<HTMLButtonElement>('review-reset').disabled = Boolean(work || fileWork);
    find<HTMLButtonElement>('review-save').disabled =
      !ready || !review?.engine || Boolean(fileWork);
    find<HTMLButtonElement>('review-attach').disabled =
      !ready || !review?.engine || !!work || !!fileWork;
    find<HTMLButtonElement>('review-pin').disabled = !rows[selected];
    find<HTMLButtonElement>('review-open-file').disabled = Boolean(work || fileWork);
    find<HTMLButtonElement>('review-restore').disabled = Boolean(work || fileWork);
    find<HTMLButtonElement>('review-probe').disabled = Boolean(work || fileWork);
    savedJobs.disabled = Boolean(work || fileWork);
    find<HTMLButtonElement>('review-remove').disabled =
      !savedJobs.value || Boolean(work || fileWork);
    find<HTMLButtonElement>('review-disconnect').disabled = local.state === 'idle';
    const profile = find('review-engine-profile');
    profile.textContent = formatKataGoProfile(local.profile);
    profile.hidden = !local.profile;
    progress.hidden = !rows.length;
    progress.max = rows.length || 1;
    progress.value = ready + failed;
    find('review-count').textContent = rows.length ? `${ready} / ${rows.length}` : '';
    find('review-timeline').hidden = !rows.length;
    const previous = selected;
    const format = new Intl.NumberFormat(getUiLocale(), { maximumFractionDigits: 1 });
    while (choices.length > rows.length + 1) choices.remove(choices.length - 1);
    if (!choices.length) choices.add(new Option(label('position'), '-1'));
    else choices.options[0]!.textContent = label('position');
    for (const [index, row] of rows.entries()) {
      const state = row.status === 'running' ? 'working' : row.status;
      const reason = byIndex.get(index)?.unavailable;
      const caption = `#${index + 1} · ${format.format(row.moveNumber)} · ${label(state)}${reason ? ' · ' + reasonLabel(reason) : ''}`;
      const option = choices.options[index + 1];
      if (!option) choices.add(new Option(caption, String(index)));
      else if (option.textContent !== caption) option.textContent = caption;
    }
    choices.value = String(previous);
    renderGraph(charts[0], rows, 'winProbabilityBlack', previous);
    renderGraph(charts[1], rows, 'scoreLeadBlack', previous);
    const result = rows[previous]?.result?.root;
    find('review-metrics').textContent = result
      ? `${label('win')} ${format.format(100 * result.winProbabilityBlack)}% · ${label('lead')} ${format.format(result.scoreLeadBlack)}`
      : '';
    const filtered = moves.filter(
      ({ color }) => colorFilter.value === 'both' || colorFilter.value === color,
    );
    const minimum = Number.isFinite(lossInput.valueAsNumber)
      ? Math.max(0, lossInput.valueAsNumber)
      : 1;
    const unavailable = filtered.filter(({ scoreLoss }) => scoreLoss === null).length;
    const changes = filtered
      .filter(
        (move): move is typeof move & { positionIndex: number; scoreLoss: number } =>
          move.positionIndex !== null &&
          move.scoreLoss !== null &&
          move.scoreLoss > 0 &&
          move.scoreLoss >= minimum,
      )
      .sort((a, b) => b.scoreLoss - a.scoreLoss || a.positionIndex - b.positionIndex);
    const currentMistake = byIndex.get(previous);
    const reasons = (['candidate-missing', 'incomplete', 'unsupported'] as const).flatMap(
      (reason) => {
        const count = filtered.filter(({ unavailable }) => unavailable === reason).length;
        return count ? [reasonLabel(reason) + ' ' + format.format(count)] : [];
      },
    );
    find('review-unscored').textContent = unavailable
      ? `${label('unscored')} · ${reasons.join(' · ')}`
      : '';
    const estimate = measurements.get(previous);
    find('review-selected-loss').textContent = estimate
      ? `${label('measured')} · ${format.format(estimate.scoreLoss ? -estimate.scoreLoss : 0)} · ${estimate.maxVisits} ${label('measureVisits')}`
      : currentMistake?.unavailable
        ? reasonLabel(currentMistake.unavailable)
        : '';
    find('review-measurements').hidden = !review?.engine;
    find<HTMLButtonElement>('review-measure').disabled =
      !!work ||
      !!fileWork ||
      !review?.canMeasure(previous) ||
      (measurements.size >= ANALYSIS_REVIEW_MEASUREMENT_LIMITS.entries && !estimate);
    find<HTMLButtonElement>('review-measures-save').disabled =
      !measurements.size || !!work || !!fileWork;
    find<HTMLButtonElement>('review-measures-open').disabled = !!work || !!fileWork;
    find<HTMLButtonElement>('review-author').disabled =
      !currentMistake?.alternative?.length || !currentMistake.scoreLoss;
    const changeList = find('review-changes');
    const active = document.activeElement;
    const checkedIndex =
      active instanceof HTMLInputElement && changeList.contains(active)
        ? active.dataset.practiceIndex
        : undefined;
    changeList.replaceChildren(
      ...changes.map((move) => {
        const { positionIndex, color, scoreLoss, moveNumber } = move;
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.dataset.index = String(positionIndex);
        button.textContent = `${label(color)} · ${format.format(moveNumber)} · −${format.format(scoreLoss)}`;
        item.append(button);
        if (move.alternative?.length) item.append(' ', practice.checkbox(move));
        return item;
      }),
    );
    if (checkedIndex !== undefined)
      changeList
        .querySelector<HTMLInputElement>(`[data-practice-index="${checkedIndex}"]`)
        ?.focus();
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (owner?.current()) render();
      });
  }
  function clearResult() {
    view?.dispose();
    view = undefined;
    detail.hidden = true;
    selected = -1;
  }
  function reset() {
    work?.cancel();
    fileWork?.cancel();
    review?.cancel();
    clearResult();
    review = undefined;
    settings = undefined;
    lease = undefined;
    announceStorage();
    announce();
    render();
  }
  function ensureOwner() {
    if (owner?.current()) return owner;
    const task = workspace.beginTask('review');
    owner = task;
    task.signal.addEventListener(
      'abort',
      () => {
        owner = undefined;
        reset();
        panel.hidden = true;
        opener.setAttribute('aria-expanded', 'false');
      },
      { once: true },
    );
    return task;
  }
  function create() {
    const { controller } = ensureOwner().target.board;
    try {
      settings = settingsFor(controller);
      review = new AnalysisReview(controller, settings);
      return review;
    } catch {
      announce('oversized');
      return undefined;
    }
  }
  function select(index: number) {
    if (!owner?.current() || !review || !settings) return;
    const row = review.rows[index];
    clearResult();
    if (row) {
      const { controller } = owner.target.board;
      if (!controller.goTo(row.nodeId).ok) return;
      selected = index;
      if (row.result) {
        detail.hidden = false;
        view = mountAnalysis(detail, {
          controller,
          provider: review.providerFor(index),
          settings,
          request: review.limits,
          locale: getUiLocale(),
        });
        void view.session.request(review.limits);
      }
    }
    render();
  }
  function showPanel() {
    ensureOwner();
    panel.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    find('review-title').focus();
    void refreshJobs();
  }
  opener.addEventListener('click', showPanel, listener);
  find('review-pin').addEventListener(
    'click',
    () => {
      const row = review?.rows[selected];
      if (owner?.current() && row) study.addPosition(owner.target.board, row.nodeId);
    },
    listener,
  );
  find('review-attach').addEventListener(
    'click',
    () => {
      const source = review;
      if (owner?.current() && source && settings)
        study.attachReview(owner.target.board, settings, () => source.save());
    },
    listener,
  );
  find('review-close').addEventListener(
    'click',
    () => {
      work?.cancel();
      fileWork?.cancel();
      practice.reset();
      panel.hidden = true;
      opener.setAttribute('aria-expanded', 'false');
      document.getElementById('app-menu')?.focus();
    },
    listener,
  );
  find('review-reset').addEventListener(
    'click',
    () => {
      reset();
      create();
      render();
    },
    listener,
  );
  find('review-run').addEventListener(
    'click',
    async () => {
      const source = review ?? create();
      if (!source) return;
      if (source.limits.maxVisits > 256) {
        announce('budget');
        render();
        return;
      }
      const task = workspace.beginTask('analysis');
      const board = task.target.board;
      let writtenCount = -1;
      let progressLease = lease;
      const recordProgress = () => {
        if (!progressLease || progressLease.blocked || !source.engine || !options.autosave())
          return;
        const count = source.rows.filter(
          ({ status }) => status === 'gap' || status === 'ready',
        ).length;
        if (writtenCount === count) return;
        const initial = writtenCount === -1;
        writtenCount = count;
        if (task.current() && (!progressLease.committed || !initial)) announceStorage('saving');
        journal.schedule(progressLease, source);
        if (initial) void journal.flush();
      };
      work = task;
      task.signal.addEventListener(
        'abort',
        () => {
          work = undefined;
          source.cancel();
          recordProgress();
          void journal.flush();
          if (local.state === 'connecting') local.disconnect();
          announce('cancelled');
          render();
        },
        { once: true },
      );
      announce('connecting');
      render();
      try {
        const provider = await local.connect();
        const engine = await local.identify();
        if (!task.current()) return;
        if (source.engine && JSON.stringify(source.engine) !== JSON.stringify(engine)) {
          announce('mismatch');
          return;
        }
        if (!progressLease && engine && settings && options.autosave()) {
          try {
            lease = progressLease = {
              source: {
                id: crypto.randomUUID(),
                filename: board.filename,
                checkpoint: board.controller.createCheckpoint(),
                settings,
              },
              revision: undefined,
            };
          } catch {
            if (!task.current()) return;
            announceStorage('failed');
          }
        }
        announce('analyzing');
        await source.run(provider, engine, () => {
          if (!task.current()) return;
          recordProgress();
          if (notice === 'analyzing' && source.readyCount) announce('running');
          schedule();
        });
        if (task.current())
          announce(
            local.state === 'unavailable'
              ? 'interrupted'
              : !source.engine && source.readyCount
                ? 'unverified'
                : source.rows.some((row) => row.status === 'error')
                  ? 'incomplete'
                  : 'complete',
          );
      } catch {
        if (task.current()) announce({ diagnostic: local.failure });
      } finally {
        void journal.flush();
        task.finish();
        if (work === task) {
          work = undefined;
          render();
        }
      }
    },
    listener,
  );
  find('review-cancel').addEventListener('click', () => work?.cancel(), listener);
  find('review-disconnect').addEventListener(
    'click',
    () => {
      work?.cancel();
      local.disconnect();
    },
    listener,
  );
  async function withFile(
    action: (task: StudioTabTask) => Promise<void>,
    failure: Label,
  ): Promise<void> {
    const task = workspace.beginTask('review-io');
    fileWork = task;
    announce();
    const clear = () => {
      if (fileWork === task) {
        fileWork = undefined;
        render();
      }
    };
    task.signal.addEventListener('abort', clear, { once: true });
    render();
    try {
      await action(task);
    } catch {
      if (task.current()) announce(failure);
    } finally {
      task.finish();
      task.signal.removeEventListener('abort', clear);
      clear();
    }
  }
  async function load(task: StudioTabTask, contents: string, policy: AnalysisSettings) {
    const loaded = await AnalysisReview.open(task.target.board.controller, policy, contents);
    if (!task.current()) return;
    clearResult();
    review = loaded;
    settings = policy;
    lease = undefined;
    announceStorage();
    announce('loaded');
  }
  find('review-restore').addEventListener(
    'click',
    () => {
      void withFile(async (task) => {
        const job = await journal.restore(savedJobs.value);
        if (!task.current()) return;
        if (!job) return announce('missing');
        const controller = task.target.board.controller;
        const { revision, progress, committed, ...source } = job;
        const adopt = (loaded: AnalysisReview) => {
          clearResult();
          review = loaded;
          settings = job.settings;
          lease = { source, revision, committed: committed ? new Set(committed) : undefined };
          announce('restored');
          announceStorage();
        };
        // Portable review fingerprints deliberately ignore labels and comments.
        // A local recovery copy also owns the exact source record.
        const scratch = new RecordController();
        try {
          const staged = await scratch.prepareCheckpointAsync(job.checkpoint, {
            signal: task.signal,
          });
          if (!staged.ok || !scratch.applyCheckpoint(staged.preview).ok)
            throw Error('Invalid checkpoint');
          await AnalysisReview.openProgress(scratch, job.settings, progress);
        } finally {
          scratch.dispose();
        }
        if (!task.current()) return;
        const prepared = await controller.prepareCheckpointAsync(job.checkpoint, {
          signal: task.signal,
        });
        if (!prepared.ok || !task.current()) return;
        await options.replace(prepared.preview, job.filename, task, () => {
          showPanel();
          void withFile(async (adoption) => {
            const restored = await AnalysisReview.openProgress(controller, job.settings, progress);
            if (adoption.current()) adopt(restored);
          }, 'invalid');
        });
      }, 'invalid');
    },
    listener,
  );
  savedJobs.addEventListener('change', render, listener);
  find('review-remove').addEventListener(
    'click',
    () => {
      const entry = jobs.find(({ id }) => id === savedJobs.value);
      if (!entry || !window.confirm(label('confirmRemove'))) return;
      void withFile(async (task) => {
        try {
          await journal.remove(entry);
          if (!task.current()) return;
          if (lease?.source.id === entry.id) lease = undefined;
          else if (lease && review?.engine && options.autosave()) {
            journal.schedule(lease, review);
            await journal.flush();
          }
          await refreshJobs();
          if (task.current()) announce('removed');
        } catch (error) {
          if (!task.current()) return;
          await refreshJobs();
          if (task.current())
            announceStorage(
              error instanceof DraftError && error.code === 'conflict' ? 'conflict' : 'failed',
            );
        }
      }, 'invalid');
    },
    listener,
  );
  find('review-probe').addEventListener(
    'click',
    () => {
      void withFile(async (task) => {
        const controller = task.target.board.controller;
        const snapshot = controller.getState();
        announce('connecting');
        const result = await local.probe(snapshot, settingsFor(controller), task.signal);
        if (task.current() && controller.getState() === snapshot) announce({ diagnostic: result });
      }, 'unavailable');
    },
    listener,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') void journal.flush();
    },
    listener,
  );
  find('review-save').addEventListener(
    'click',
    () => {
      if (!review) return;
      const source = review;
      void withFile(async (task) => {
        const payload = await source.save();
        if (!task.current()) return;
        download(task, 'review', payload);
        announce('filesaved');
      }, 'saveError');
    },
    listener,
  );
  function download(task: StudioTabTask, kind: string, payload: string) {
    const name = task.target.board.filename.replace(/\.sgf$/i, '');
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.banora-${kind}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  find('review-measure').addEventListener(
    'click',
    async () => {
      const source = review;
      const index = selected;
      if (
        !owner?.current() ||
        !source?.canMeasure(index) ||
        work ||
        fileWork ||
        (measurements.size >= ANALYSIS_REVIEW_MEASUREMENT_LIMITS.entries &&
          !measurements.has(index))
      )
        return;
      const task = workspace.beginTask('analysis');
      work = task;
      task.signal.addEventListener(
        'abort',
        () => {
          if (work === task) {
            work = undefined;
            if (owner?.current()) {
              announce('cancelled');
              render();
            }
          }
        },
        { once: true },
      );
      announce('measuring');
      render();
      try {
        const provider = await local.connect();
        const engine = await local.identify();
        if (!task.current() || review !== source) return;
        if (!engine || JSON.stringify(engine) !== JSON.stringify(source.engine)) {
          announce('mismatch');
          return;
        }
        const estimate = await source.measureMove(index, provider, engine, task.signal);
        if (!task.current()) return;
        const verified = await local.identify();
        if (!task.current() || review !== source) return;
        if (
          (await local.connect()) !== provider ||
          JSON.stringify(verified) !== JSON.stringify(engine)
        ) {
          if (task.current()) announce('mismatch');
          return;
        }
        if (task.current() && review === source) {
          measurements.set(index, estimate);
          announce();
        }
      } catch {
        if (task.current()) announce('measureFailed');
      } finally {
        task.finish();
        if (work === task) {
          work = undefined;
          render();
        }
      }
    },
    listener,
  );
  find('review-measures-save').addEventListener(
    'click',
    () => {
      const source = review;
      if (!source || !measurements.size || work || fileWork) return;
      void withFile(async (task) => {
        const payload = await source.saveMeasurements([...measurements.values()]);
        if (task.current() && review === source) {
          download(task, 'review-measurements', payload);
          announce('filesaved');
        }
      }, 'saveError');
    },
    listener,
  );
  const measurementFile = find<HTMLInputElement>('review-measures-file');
  find('review-measures-open').addEventListener('click', () => measurementFile.click(), listener);
  measurementFile.addEventListener(
    'change',
    () => {
      const source = review;
      const file = measurementFile.files?.[0];
      measurementFile.value = '';
      if (!owner?.current() || !file || !source?.engine || work || fileWork) return;
      void withFile(async (task) => {
        if (file.size > ANALYSIS_REVIEW_MEASUREMENT_LIMITS.bytes) throw RangeError();
        const loaded = await source.openMeasurements(await file.text());
        if (!task.current() || review !== source) return;
        const next = new Map(measurements);
        for (const entry of loaded) next.set(entry.positionIndex, entry);
        if (next.size > ANALYSIS_REVIEW_MEASUREMENT_LIMITS.entries) throw RangeError();
        for (const entry of loaded) measurements.set(entry.positionIndex, entry);
        announce('estimatesOpened');
      }, 'invalidMeasures');
    },
    listener,
  );
  const input = find<HTMLInputElement>('review-file');
  find('review-open-file').addEventListener('click', () => input.click(), listener);
  input.addEventListener(
    'change',
    () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file || !owner?.current() || work) return;
      void withFile(async (task) => {
        if (file.size > ANALYSIS_REVIEW_LIMITS.bytes) throw RangeError();
        const contents = await file.text();
        if (!task.current()) return;
        const { controller } = task.target.board;
        await load(task, contents, settingsFor(controller));
      }, 'invalid');
    },
    listener,
  );
  choices.addEventListener('change', () => select(Number(choices.value)), listener);
  colorFilter.addEventListener('change', render, listener);
  lossInput.addEventListener('input', render, listener);
  find('review-author').addEventListener(
    'click',
    () => {
      const move = review?.moves.find(({ positionIndex }) => positionIndex === selected);
      if (!owner?.current() || !move?.scoreLoss || !move.alternative?.length) return;
      if (owner.target.board.controller.getState().node.id !== review?.rows[selected]?.nodeId) {
        select(selected);
        if (!owner?.current() || selected !== move.positionIndex) return;
      }
      options.author(move.alternative);
    },
    listener,
  );
  for (const chart of charts)
    chart.addEventListener(
      'click',
      (event) => {
        const transform = chart.getScreenCTM();
        if (!transform || !review) return;
        const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse()).x;
        const last = review.rows.length - 1;
        select(Math.max(0, Math.min(last, Math.round(((x - 8) * last) / 340))));
      },
      listener,
    );
  find('review-changes').addEventListener(
    'click',
    ({ target }) => {
      if (!(target instanceof Element)) return;
      const index = target.closest<HTMLElement>('[data-index]')?.dataset.index;
      if (index !== undefined) select(Number(index));
    },
    listener,
  );
  const localize = () => {
    setUiText(opener, 'Review game');
    for (const element of panel.querySelectorAll<HTMLElement>('[data-review]'))
      element.textContent = label(element.dataset.review as Label);
    announce(notice);
    announceStorage(storageNotice);
    renderJobs();
    view?.update({ locale: getUiLocale() });
    render();
  };
  const unsubscribeLocale = subscribeUiLanguage(localize);
  const unsubscribeLocal = local.subscribe(() => {
    if (local.state === 'unavailable') review?.cancel();
    schedule();
  });
  localize();
  return {
    openAttached(board: StudioBoard, attachment: { settings: AnalysisSettings; archive: string }) {
      if (board !== workspace.active || work || fileWork) return;
      showPanel();
      void withFile((task) => load(task, attachment.archive, attachment.settings), 'invalid');
    },
    dispose() {
      owner?.cancel();
      journal.close();
      cancelAnimationFrame(frame);
      unsubscribeLocale();
      unsubscribeLocal();
      abort.abort();
    },
    stopSaving() {
      journal.stopSaving();
      announceStorage();
    },
  };
}
