import type { BatchMove } from './training-batch.js';
import { STUDIO_REVIEW_MAX_VISITS } from '../katago-cli/review-limit.js';
import {
  AnalysisReview,
  ANALYSIS_REVIEW_LIMITS,
  ANALYSIS_REVIEW_MEASUREMENT_LIMITS,
} from '@0disoft/banora/analysis';
import type {
  AnalysisReviewMeasurement,
  AnalysisReviewMove,
  AnalysisReviewPosition,
  AnalysisSettings,
} from '@0disoft/banora/analysis';
import { mountAnalysis } from '@0disoft/banora/analysis-view';
import type { AnalysisView } from '@0disoft/banora/analysis-view';
import { RecordController } from '@0disoft/banora/controller';
import type { RecordCheckpointPreview } from '@0disoft/banora/controller';
import type { Point } from '@0disoft/banora/core';
import { getRuleProfile } from '@0disoft/banora/rules';
import {
  featureText,
  type FeatureKey,
  getUiLocale,
  setUiText,
  subscribeUiLanguage,
  translateUi,
} from '../ui-language.js';
import type { StudioKataGoConnection } from './katago-connection.js';
import type { KataGoDiagnostic } from './katago-diagnostics.js';
import { formatKataGoDiagnostic, formatKataGoProfile } from './katago-diagnostics.js';
import type { StudioBoard, StudioTabTask, StudioWorkspace } from './workspace.js';
import { ReviewJournal } from './review-journal.js';
import type { ReviewLease } from './review-journal.js';
import { DraftError } from './draft-store.js';
import type { DraftErrorCode, ReviewJobEntry } from './draft-store.js';
import { mountReviewPractice } from './review-practice.js';
import type { ReviewPuzzleAuthoring } from './puzzle-author-controls.js';
import { createReviewGraph } from './review-graph.js';
import { mountReviewDrill } from './review-drill.js';
import { ReviewTasks, executeReview } from './review-tasks.js';
import { reviewPlanner } from './review-planner.js';
import { mountTraining } from './personal-training.js';
import type { OpenTrainingRecord } from './personal-training.js';
import { reviewPair } from './review-pair.js';
import './game-review.css';

type Label = FeatureKey<'review'>;
const label = featureText('review');
const readFailures: Partial<Record<DraftErrorCode, string>> = {
  unavailable: 'Local storage unavailable. Download a backup.',
  blocked: 'Close other Studio tabs and retry.',
  timeout: 'Storage timed out. Retry or download a backup.',
  quota: 'Storage full. Delete a draft or download a backup.',
};
const moveUnavailableLabel = {
  incomplete: 'pendingLoss',
  'candidate-missing': 'candidate-missing',
  unsupported: 'unsupportedPosition',
} as const;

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

export function mountGameReview(
  panel: HTMLElement,
  workspace: StudioWorkspace,
  local: StudioKataGoConnection,
  study: import('./training-teaching.js').TeachingTarget & {
    addPosition(board: StudioBoard, nodeId: string): void;
    attachReview(board: StudioBoard, settings: AnalysisSettings, save: () => Promise<string>): void;
    hasPuzzle(board: StudioBoard, id: string): boolean;
  },
  options: {
    openRecord: OpenTrainingRecord;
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
    <div class="review-progress"><progress id="review-progress" aria-labelledby="review-title" hidden></progress>
      <span id="review-count"></span></div>
    <button type="button" id="review-training" class="button" aria-controls="personal-training"></button>
    <button type="button" class="button" id="review-close" data-review="close"></button></div>

    <p id="review-engine-profile" hidden></p><p id="review-status" role="status"></p>
    <p id="review-storage-status" role="status"></p>
    <div id="review-setup">
      <p data-review="help"></p><section id="review-plan"></section>
      <div class="review-budget"><output id="review-estimate"></output>
      <output id="review-requests" aria-live="polite"></output>
      <div class="review-actions review-execution">
        <button type="button" class="button primary" id="review-run" data-review="run"></button>
        <button type="button" class="button" id="review-cancel" data-review="cancel"></button>
        <button type="button" class="button" id="review-reset" data-review="reset"></button>
        <button type="button" class="button" id="review-disconnect" data-review="disconnect"></button>
      </div>
      </div>
      <div class="review-actions review-files">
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
    </div>
    <div id="review-timeline" hidden>
      <div class="review-stage">
        <div id="review-navigation" hidden>
          <label for="review-seek" id="review-cursor"></label>
          <input type="range" id="review-seek" step="1" aria-labelledby="review-position-label" aria-describedby="review-metrics">
        </div>
        <div id="review-detail" hidden></div>
        <div class="review-plots">
          <figure><figcaption data-review="win"></figcaption><svg viewBox="0 0 356 102" id="review-win" aria-hidden="true"></svg></figure>
          <figure><figcaption data-review="lead"></figcaption><svg viewBox="0 0 356 102" id="review-lead" aria-hidden="true"></svg></figure>
        </div>
      </div>
      <div class="review-rail">
        <div id="review-pair" hidden>
          <button type="button" class="button"></button>
          <button type="button" class="button"></button>
        </div>
        <div class="review-actions review-location"><label><span id="review-position-label" data-review="position"></span> <select id="review-position"></select></label>
        <button type="button" class="button" id="review-pin" data-review="pin"></button></div>
        <p id="review-metrics" role="status"></p>
        <p id="review-selected-loss" role="status"></p>
        <h3 data-review="changes"></h3>
        <div class="review-filters"><div class="review-actions">
          <label><span data-review="color"></span>
            <select id="review-color"><option value="both" data-review="both"></option><option value="black" data-review="black"></option><option value="white" data-review="white"></option></select>
          </label>
          <label><span data-review="loss"></span> <input type="number" id="review-loss" min="0" step="0.1" value="1"></label>
        </div>
        <div id="review-drill"></div></div><ol id="review-changes"></ol>
        <p id="review-unscored"></p>
        <button id="review-author" class="button" type="button" data-review="author"></button>
        <div id="review-practice" hidden></div>

        <div id="review-measurements" class="review-actions" hidden>
          <button id="review-measure" class="button" type="button" data-review="measure"></button>
          <button id="review-measures-save" class="button" type="button" data-review="saveMeasures"></button>
          <button id="review-measures-open" class="button" type="button" data-review="openMeasures"></button>
          <input id="review-measures-file" type="file" accept="application/json,.json" hidden>
        </div>
      </div>
    </div>
    <details id="personal-training"></details>
`;
  const find = <T extends Element = HTMLElement>(id: string) => panel.querySelector<T>(`#${id}`)!;
  const opener = document.querySelector<HTMLButtonElement>('#review-open')!;
  const abort = new AbortController();
  const listener = { signal: abort.signal };
  const trainingShortcut = find('review-training');
  trainingShortcut.addEventListener(
    'click',
    () => {
      const section = find<HTMLDetailsElement>('personal-training');
      section.open = true;
      section.querySelector('summary')?.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    },
    listener,
  );
  const connectNotice = find('review-status');
  const choices = find<HTMLSelectElement>('review-position');
  const seek = find<HTMLInputElement>('review-seek');
  const detail = find('review-detail');
  const pair = reviewPair(find('review-pair'), abort.signal);
  const timeline = find('review-timeline');
  const setup = find('review-setup');
  const progress = find<HTMLProgressElement>('review-progress');
  const colorFilter = find<HTMLSelectElement>('review-color');
  const lossInput = find<HTMLInputElement>('review-loss');
  const savedJobs = find<HTMLSelectElement>('review-saved-jobs');
  const charts = [find<SVGSVGElement>('review-win'), find<SVGSVGElement>('review-lead')] as const;

  const tasks = new ReviewTasks(workspace, render);
  let work: StudioTabTask | undefined;
  const planner = reviewPlanner(
    find('review-plan'),
    find<HTMLOutputElement>('review-estimate'),
    find<HTMLOutputElement>('review-requests'),
    abort.signal,
    render,
  );
  let paired:
    | {
        review: AnalysisReview;
        lease?: ReviewLease;
        restore: () => void;
        measurements: Map<number, AnalysisReviewMeasurement>;
      }
    | undefined;
  let review: AnalysisReview | undefined;
  let settings: AnalysisSettings | undefined;
  let view: AnalysisView | undefined;
  let selected = -1;
  let frame = 0;
  type ReviewNotice = Label | { diagnostic: KataGoDiagnostic } | { storage: string };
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
  const training = mountTraining(
    find<HTMLDetailsElement>('personal-training'),
    options.openRecord,
    abort.signal,
    study,
  );
  const drill = mountReviewDrill(find('review-drill'), practice, abort.signal);
  const plots = panel.querySelector<HTMLElement>('.review-plots')!;
  const win = createReviewGraph(charts[0], 'winProbabilityBlack');
  const lead = createReviewGraph(charts[1], 'scoreLeadBlack');
  const changeList = find('review-changes');
  let activeChange: Element | undefined;
  let lastLargest = 0;
  const items = new WeakMap<
    AnalysisReviewMove,
    { item: HTMLLIElement; input?: HTMLInputElement }
  >();
  let lastLocale: string | undefined;
  let lastRows: readonly AnalysisReviewPosition[] = [];
  let lastMoves: readonly AnalysisReviewMove[] = [];
  let byIndex = new Map<number | null, AnalysisReviewMove>();
  let sorted: (AnalysisReviewMove & { positionIndex: number; scoreLoss: number })[] = [];
  const journal = new ReviewJournal((saved, message) => {
    if (lease === saved && tasks.owner?.current() && options.autosave()) {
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
    savedJobs.disabled = Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-remove').disabled =
      !savedJobs.value || Boolean(work || tasks.file);
  }

  async function refreshJobs() {
    const task = tasks.owner;
    const current = lease;
    const revision = current?.revision;
    try {
      const entries = await journal.list();
      if (tasks.owner !== task || !task?.current()) return;
      jobs = entries;
      if (
        current &&
        lease === current &&
        revision &&
        current.revision === revision &&
        storageNotice === 'saved' &&
        !entries.some(({ id }) => id === current.source.id)
      ) {
        lease = undefined;
        announceStorage('removed');
      }
      renderJobs();
    } catch {
      if (tasks.owner === task && task?.current()) announceStorage('failed');
    }
  }

  function announceStorage(message?: Label) {
    storageNotice = message;
    const status = find('review-storage-status');
    status.classList.toggle(
      'storage-warning',
      message === 'failed' || message === 'conflict' || message === 'full',
    );
    status.textContent = message ? label(message) : '';
  }
  function announce(message?: ReviewNotice) {
    notice = message;
    connectNotice.textContent = !message
      ? ''
      : typeof message === 'string'
        ? label(message)
        : 'storage' in message
          ? translateUi(message.storage)
          : formatKataGoDiagnostic(message.diagnostic);
  }
  function render() {
    practice.update(review, tasks.owner);
    if (measuredReview !== review) {
      measuredReview = review;
      measurements.clear();
    }
    const rows = review?.rows ?? [];
    const moves = review?.moves ?? [];
    const locale = getUiLocale();
    const translated = locale !== lastLocale;
    const oldIndex = byIndex;
    if (moves !== lastMoves) {
      byIndex = new Map(moves.map((move) => [move.positionIndex, move]));
      sorted = moves
        .filter(
          (move): move is AnalysisReviewMove & { positionIndex: number; scoreLoss: number } =>
            move.positionIndex !== null && move.scoreLoss !== null && move.scoreLoss > 0,
        )
        .sort((a, b) => b.scoreLoss - a.scoreLoss || a.positionIndex - b.positionIndex);
      lastMoves = moves;
    }
    const reasonLabel = (reason: keyof typeof moveUnavailableLabel) =>
      label(moveUnavailableLabel[reason]);
    const ready = rows.filter((row) => row.status === 'ready').length;
    const failed = rows.filter((row) => row.status === 'error' || row.status === 'gap').length;
    const busy = Boolean(work || tasks.file);
    const available = planner.render(
      review,
      busy,
      Boolean(paired),
      review?.limits.maxVisits === 32 && ranked().length > 0,
    );
    find<HTMLButtonElement>('review-run').disabled = busy || !available;
    find<HTMLButtonElement>('review-cancel').disabled = !work;
    find<HTMLButtonElement>('review-reset').disabled = Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-save').disabled =
      !ready || !review?.engine || Boolean(tasks.file);
    find<HTMLButtonElement>('review-attach').disabled =
      !ready || !review?.engine || !!work || !!tasks.file;
    find<HTMLButtonElement>('review-pin').disabled = !rows[selected];
    find<HTMLButtonElement>('review-open-file').disabled = Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-restore').disabled = Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-probe').disabled = Boolean(work || tasks.file);
    savedJobs.disabled = Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-remove').disabled =
      !savedJobs.value || Boolean(work || tasks.file);
    find<HTMLButtonElement>('review-disconnect').disabled = local.state === 'idle';
    const profile = find('review-engine-profile');
    profile.textContent = formatKataGoProfile(local.profile);
    profile.hidden = !local.profile;
    progress.hidden = !rows.length;
    progress.max = rows.length || 1;
    progress.value = ready + failed;
    find('review-count').textContent = rows.length ? `${ready} / ${rows.length}` : '';
    timeline.hidden = !rows.length;
    timeline.classList.toggle('review-pending', !ready && !failed);
    if (ready && !busy && setup.nextElementSibling === timeline) setup.before(timeline);
    if (!ready && timeline.nextElementSibling === setup) setup.after(timeline);
    const previous = selected;
    const format = new Intl.NumberFormat(getUiLocale(), { maximumFractionDigits: 1 });
    while (choices.length > rows.length + 1) choices.remove(choices.length - 1);
    if (!choices.length) choices.add(new Option(label('position'), '-1'));
    else if (translated) choices.options[0]!.textContent = label('position');
    for (const [index, row] of rows.entries()) {
      if (!translated && row === lastRows[index] && oldIndex.get(index) === byIndex.get(index))
        continue;
      const state = row.status === 'running' ? 'working' : row.status;
      const reason = byIndex.get(index)?.unavailable;
      const caption = `#${index + 1} · ${translateUi('Move ' + row.moveNumber)} · ${label(state)}${reason ? ' · ' + reasonLabel(reason) : ''}`;
      const option = choices.options[index + 1];
      if (!option) choices.add(new Option(caption, String(index)));
      else if (option.textContent !== caption) option.textContent = caption;
    }
    choices.value = String(previous);
    lastRows = rows;
    lastLocale = locale;
    win(rows, previous, label('position'));
    lead(rows, previous, label('position'));
    const row = rows[previous];
    const result = row?.result?.root;
    find('review-navigation').hidden = !ready;
    seek.min = previous < 0 ? '-1' : '0';
    seek.max = String(rows.length - 1);
    seek.value = String(previous);
    const currentMove = byIndex.get(previous);
    const description = row
      ? [
          label('position') + ' #' + (previous + 1) + ' / ' + rows.length,
          translateUi('Move ' + row.moveNumber),
          currentMove && currentMove.unavailable !== 'unsupported'
            ? label('beforeMove', { number: String(currentMove.moveNumber) })
            : '',
          label(row.status === 'running' ? 'working' : row.status),
        ]
          .filter(Boolean)
          .join(' · ')
      : label('position');
    seek.setAttribute('aria-valuetext', description);
    find('review-cursor').textContent = description;
    syncDetail();
    find('review-metrics').textContent = result
      ? `${label('win')} ${format.format(100 * result.winProbabilityBlack)}% · ${label('lead')} ${format.format(result.scoreLeadBlack)} · ${result.visits} ${label('visits')} · ${label(rows[previous]?.origin ?? 'live')}`
      : '';
    const filtered = moves.filter(
      ({ color }) => colorFilter.value === 'both' || colorFilter.value === color,
    );
    const minimum = Number.isFinite(lossInput.valueAsNumber)
      ? Math.max(0, lossInput.valueAsNumber)
      : 1;
    const unavailable = filtered.filter(({ scoreLoss }) => scoreLoss === null).length;
    const color = colorFilter.value;
    const changes = sorted.filter(
      (move) => move.scoreLoss >= minimum && (color === 'both' || move.color === color),
    );
    drill.update(review, tasks.owner, changes, Boolean(work || tasks.file));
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
    const personalMoves: BatchMove[] = changes.map(
      ({ positionIndex: index, moveNumber: number, scoreLoss: loss }) => ({ index, number, loss }),
    );
    for (const [index, estimate] of measurements) {
      const move = byIndex.get(index);
      if (
        move &&
        estimate.scoreLoss > 0 &&
        estimate.scoreLoss >= minimum &&
        (color === 'both' || color === move.color)
      )
        personalMoves.push({ index, number: move.moveNumber, loss: estimate.scoreLoss, estimate });
    }
    training.update(tasks.owner, review, previous, estimate, busy, personalMoves);
    find('review-selected-loss').textContent = estimate
      ? `${label('measured')} · ${format.format(estimate.scoreLoss ? -estimate.scoreLoss : 0)} · ${estimate.maxVisits} ${label('measureVisits')}`
      : currentMistake?.unavailable
        ? reasonLabel(currentMistake.unavailable)
        : '';
    find('review-measurements').hidden = !review?.engine;
    find<HTMLButtonElement>('review-measure').disabled =
      !!work ||
      !!tasks.file ||
      !review?.canMeasure(previous) ||
      (measurements.size >= ANALYSIS_REVIEW_MEASUREMENT_LIMITS.entries && !estimate);
    find<HTMLButtonElement>('review-measures-save').disabled =
      !measurements.size || !!work || !!tasks.file;
    find<HTMLButtonElement>('review-measures-open').disabled = !!work || !!tasks.file;
    find<HTMLButtonElement>('review-author').disabled =
      !currentMistake?.alternative?.length || !currentMistake.scoreLoss;
    const visible = new Set<HTMLLIElement>();
    const largest = sorted[0]?.scoreLoss ?? 1;
    let nextActive: Element | undefined;
    for (const move of changes) {
      let entry = items.get(move);
      if (!entry || entry.item.lang !== locale) {
        const { positionIndex, color, scoreLoss, moveNumber } = move;
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.dataset.index = String(positionIndex);
        const loss = document.createElement('strong');
        loss.textContent = '−' + format.format(scoreLoss);
        const moveLabel = label(color) + ' · ' + format.format(moveNumber);
        button.setAttribute('aria-label', moveLabel + ' · ' + loss.textContent);
        button.append(moveLabel, loss);
        item.append(button);

        item.lang = locale;
        const input = move.alternative?.length ? practice.checkbox(move) : undefined;
        if (input) item.append(' ', input);
        entry = { item, input };
        items.set(move, entry);
      } else if (entry.input) practice.syncCheckbox(entry.input);
      if (move.positionIndex === previous) nextActive = entry.item.firstElementChild!;
      if (lastLargest !== largest || !entry.item.isConnected)
        entry.item.style.setProperty('--loss', ((100 * move.scoreLoss) / largest).toFixed(2) + '%');
      visible.add(entry.item);
    }
    lastLargest = largest;
    if (activeChange !== nextActive) {
      activeChange?.removeAttribute('aria-current');
      nextActive?.setAttribute('aria-current', 'true');
      activeChange = nextActive;
    }
    for (const item of Array.from(changeList.children))
      if (!visible.has(item as HTMLLIElement)) item.remove();
    let cursor = changeList.firstElementChild;
    for (const item of visible) {
      if (cursor === item) cursor = cursor.nextElementSibling;
      else changeList.insertBefore(item, cursor);
    }
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (tasks.owner?.current()) render();
      });
  }
  let stopFollowing: (() => void) | undefined;
  function syncDetail() {
    if (selected < 0 || !review || !settings || !tasks.owner?.current()) return;
    const { controller } = tasks.owner.target.board;
    const row = review.rows[selected];
    if (!row?.result || controller.getState().node.id !== row.nodeId) {
      disposeDetail();
      return;
    }
    if (view) return;
    detail.hidden = false;
    find('review-selected-loss').after(plots);
    const comparison = review.comparisonAt(selected);
    const played = comparison?.played;
    const recommended = comparison?.recommended;
    const highlights =
      played?.scoreLoss && recommended
        ? { playedRank: played.rank, recommendedRank: recommended.rank }
        : undefined;
    const mounted = mountAnalysis(detail, {
      highlights,
      controller,
      provider: review.providerFor(selected),
      settings,
      request: review.limits,
      locale: getUiLocale(),
    });
    view = mounted;
    if (highlights && played && recommended)
      pair.show(mounted, played, recommended, controller.getState().position.height);
    void mounted.session.request(review.limits);
  }
  function disposeDetail() {
    pair.clear();
    view?.dispose();
    view = undefined;
    detail.hidden = true;
    if (detail.nextElementSibling !== plots) detail.after(plots);
  }
  function clearResult() {
    stopFollowing?.();
    stopFollowing = undefined;
    disposeDetail();
    selected = -1;
  }
  function reset() {
    work?.cancel();
    tasks.file?.cancel();
    review?.cancel();
    clearResult();
    paired = undefined;
    planner.reset();
    planner.depth.value = '256';
    review = undefined;
    settings = undefined;
    lease = undefined;
    announceStorage();
    announce();
    render();
  }
  function ensureOwner() {
    return tasks.acquire(() => {
      reset();
      panel.hidden = true;
      opener.setAttribute('aria-expanded', 'false');
    });
  }
  function create() {
    const { controller } = ensureOwner().target.board;
    try {
      settings = settingsFor(controller);
      review = new AnalysisReview(controller, settings, {
        maxVisits: Number(planner.depth.value) || 256,
      });
      return review;
    } catch {
      announce('oversized');
      return undefined;
    }
  }
  const ranked = () =>
    review?.mistakes(
      Number.isFinite(lossInput.valueAsNumber) ? Math.max(0, lossInput.valueAsNumber) : 1,
    ) ?? [];
  planner.depth.addEventListener(
    'input',
    () => {
      if (
        review &&
        !review.engine &&
        !review.readyCount &&
        !paired &&
        !work &&
        !tasks.file &&
        settings &&
        tasks.owner?.current()
      ) {
        review = new AnalysisReview(
          tasks.owner.target.board.controller,
          settings,
          { maxVisits: Number(planner.depth.value) },
          review.branch,
        );
      }
    },
    listener,
  );
  function switchPass() {
    if (!tasks.owner?.current() || !review || !settings || work || tasks.file) return;
    const indices = ranked();
    if (!paired && (!indices.length || review.limits.maxVisits !== 32)) return;
    const restore = planner.snapshot();
    if (!restore) return;
    const next = paired ?? {
      review: new AnalysisReview(
        tasks.owner.target.board.controller,
        settings,
        { maxVisits: 256 },
        review.branch,
      ),
      restore: () => planner.reset(indices),
      measurements: new Map<number, AnalysisReviewMeasurement>(),
      lease: undefined,
    };
    paired = {
      review,
      lease,
      measurements: new Map(measurements),
      restore,
    };
    clearResult();
    review = next.review;
    lease = next.lease;
    measuredReview = review;
    measurements.clear();
    for (const [i, m] of next.measurements) measurements.set(i, m);
    next.restore();
    announce();
    announceStorage();
    render();
  }
  find('review-refine').addEventListener('click', switchPass, listener);
  find('review-swap').addEventListener('click', switchPass, listener);
  function select(index: number) {
    if (!tasks.owner?.current() || !review || !settings) return;
    const row = review.rows[index];
    clearResult();
    if (row) {
      const { controller } = tasks.owner.target.board;
      if (!controller.goTo(row.nodeId).ok) return;
      selected = index;
      stopFollowing = controller.subscribe(syncDetail);
    }
    render();
  }
  function showPanel() {
    ensureOwner();
    panel.hidden = false;
    render();
    opener.setAttribute('aria-expanded', 'true');
    find('review-title').focus();
    void refreshJobs();
  }
  opener.addEventListener(
    'click',
    () => {
      ensureOwner();
      if (!review && !tasks.file && !work) create();
      showPanel();
    },
    listener,
  );
  find('review-pin').addEventListener(
    'click',
    () => {
      const row = review?.rows[selected];
      if (tasks.owner?.current() && row) study.addPosition(tasks.owner.target.board, row.nodeId);
    },
    listener,
  );
  find('review-attach').addEventListener(
    'click',
    () => {
      const source = review;
      if (tasks.owner?.current() && source && settings)
        study.attachReview(tasks.owner.target.board, settings, () => source.save());
    },
    listener,
  );
  find('review-close').addEventListener(
    'click',
    () => {
      work?.cancel();
      tasks.file?.cancel();
      training.close();
      drill.close();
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
  find('review-forecast').addEventListener(
    'click',
    () => {
      const source = review;
      if (!source || work || tasks.file) return;
      planner.invalidate();
      void withFile(async (task) => {
        const provider = await local.connect();
        if (!task.current() || source !== review) return;
        const engine = await local.identify(task.signal);
        if (!task.current() || source !== review) return;
        if (!engine) {
          announce('unverified');
          return;
        }
        try {
          planner.showForecast(source, source.estimate(provider, engine, planner.selection()));
        } catch {
          announce('mismatch');
        }
      }, 'unavailable');
    },
    listener,
  );
  find('review-run').addEventListener(
    'click',
    async () => {
      const source = review ?? create();
      if (!source) return;
      if (source.limits.maxVisits > STUDIO_REVIEW_MAX_VISITS) {
        announce('budget');
        render();
        return;
      }
      const selection = planner.selection();
      const plan = source.plan(selection);
      if (!plan.positions.length && !(selection.cache?.size && plan.deferred)) {
        render();
        return;
      }
      const task = workspace.beginTask('analysis');
      const board = task.target.board;
      let writtenCount = -1;
      planner.invalidate();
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
        const outcome = await executeReview(
          task,
          local,
          source,
          selection,
          (proven) => {
            if (!progressLease && proven && settings && options.autosave()) {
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
          },
          () => {
            if (!task.current()) return;
            recordProgress();
            if (notice === 'analyzing' && source.readyCount) announce('running');
            schedule();
          },
        );
        if (outcome && task.current()) announce(outcome);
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
    announce();
    return tasks.transfer(action, () => announce(failure));
  }
  async function load(
    task: StudioTabTask,
    contents: string,
    policy: AnalysisSettings,
    indices?: number[],
    budget?: string,
  ) {
    const controller = task.target.board.controller;
    const loaded = indices
      ? await AnalysisReview.openProgress(controller, policy, contents)
      : await AnalysisReview.open(controller, policy, contents);
    if (
      indices &&
      (!indices.length || loaded.plan({ indices }).positions.length !== indices.length)
    )
      throw Error('Invalid reanalysis selection');
    if (!task.current()) return;
    clearResult();
    paired = undefined;
    planner.reset(indices, budget);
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
        const requestedId = savedJobs.value;
        let job;
        try {
          job = await journal.restore(requestedId);
        } catch (error) {
          if (!(error instanceof DraftError) || error.code === 'invalid') throw error;
          if (task.current())
            announce({ storage: readFailures[error.code] ?? 'Check local storage.' });
          return;
        }
        if (!task.current()) return;
        if (!job) {
          await refreshJobs();
          if (task.current()) announce(requestedId ? 'removed' : 'missing');
          return;
        }
        const controller = task.target.board.controller;
        const { revision, progress, committed, ...source } = job;
        const adopt = (loaded: AnalysisReview) => {
          clearResult();
          paired = undefined;
          planner.reset();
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
          if (paired?.lease?.source.id === entry.id) paired.lease = undefined;
          if (lease?.source.id === entry.id) {
            lease = undefined;
            announceStorage();
          } else if (lease && review?.engine && options.autosave()) {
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
        !tasks.owner?.current() ||
        !source?.canMeasure(index) ||
        work ||
        tasks.file ||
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
            if (tasks.owner?.current()) {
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
        const engine = await local.identify(task.signal);
        if (!task.current() || review !== source) return;
        if (!engine || JSON.stringify(engine) !== JSON.stringify(source.engine)) {
          announce('mismatch');
          return;
        }
        const estimate = await source.measureMove(index, provider, engine, task.signal);
        if (!task.current()) return;
        const verified = await local.identify(task.signal);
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
      if (!source || !measurements.size || work || tasks.file) return;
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
      if (!tasks.owner?.current() || !file || !source?.engine || work || tasks.file) return;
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
      if (!file || !tasks.owner?.current() || work) return;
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
  seek.addEventListener('input', () => select(seek.valueAsNumber), listener);
  choices.addEventListener('change', () => select(Number(choices.value)), listener);
  colorFilter.addEventListener('change', render, listener);
  lossInput.addEventListener('input', render, listener);
  find('review-author').addEventListener(
    'click',
    () => {
      const move = review?.moves.find(({ positionIndex }) => positionIndex === selected);
      if (!tasks.owner?.current() || !move?.scoreLoss || !move.alternative?.length) return;
      if (
        tasks.owner.target.board.controller.getState().node.id !== review?.rows[selected]?.nodeId
      ) {
        select(selected);
        if (!tasks.owner?.current() || selected !== move.positionIndex) return;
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
      if (index !== undefined) {
        select(Number(index));
        if (!detail.hidden) timeline.scrollIntoView({ block: 'start' });
      }
    },
    listener,
  );
  const localize = () => {
    setUiText(opener, 'Review game');
    trainingShortcut.textContent = featureText('training')('title');
    for (const element of panel.querySelectorAll<HTMLElement>('[data-review]'))
      element.textContent = label(element.dataset.review as Label);
    announce(notice);
    announceStorage(storageNotice);
    renderJobs();
    pair.localize();
    view?.update({ locale: getUiLocale() });
    render();
  };
  const unsubscribeLocale = subscribeUiLanguage(localize);
  const unsubscribeLocal = local.subscribe(() => {
    planner.invalidate();
    if (local.state === 'unavailable') review?.cancel();
    schedule();
  });
  localize();
  return {
    busy: () => Boolean(work || tasks.file),
    prepareRevision(board: StudioBoard, progress: string, indices: number[]) {
      // Replacing the record releases the previous review owner and resets its planner.
      const budget = planner.captureBudget();
      return () => {
        if (board !== workspace.active || work || tasks.file) return;
        showPanel();
        void withFile(
          (task) => load(task, progress, settingsFor(board.controller), indices, budget),
          'invalid',
        );
      };
    },
    openAttached(board: StudioBoard, attachment: { settings: AnalysisSettings; archive: string }) {
      if (board !== workspace.active || work || tasks.file) return;
      showPanel();
      void withFile((task) => load(task, attachment.archive, attachment.settings), 'invalid');
    },
    dispose() {
      tasks.owner?.cancel();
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
