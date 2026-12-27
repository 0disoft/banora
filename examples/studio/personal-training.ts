import {
  mountBatch,
  answerLength,
  showLines,
  readLines,
  type BatchMove,
} from './training-batch.js';
import { mountTeaching } from './training-teaching.js';
import type { TeachingTarget } from './training-teaching.js';
import { matchApproval } from './training-approval.js';
import { summary } from './training-database.js';
import { dailyLibrary, claimDaily, skipDaily } from './training-checkpoint.js';
import {
  DailyConflict,
  DailySession,
  dailyPlan,
  resumeEntries,
  type DailyCheckpoint,
} from './training-session.js';
import { mountTransfer } from './training-transfer.js';
import type { AnalysisReview, AnalysisReviewMeasurement } from '@0disoft/banora/analysis';
import { createPracticePuzzle } from '@0disoft/banora/puzzle';
import { mountPuzzle } from '@0disoft/banora/puzzle-view';
import type { PuzzleView } from '@0disoft/banora/puzzle-view';
import { pointToSgf, serializeSgf, recordNodeAt } from '@0disoft/banora/sgf';
import type { RecordLocator } from '@0disoft/banora/sgf';
import type { Point } from '@0disoft/banora/core';
import { featureText, type FeatureKey, getUiLocale } from '../ui-language.js';
import type { StudioTabTask } from './workspace.js';
import {
  canonical,
  reviseTraining,
  addTraining,
  changeTraining,
  readTrainingSource,
  readTrainingItem,
  sourceDigest,
} from './training-store.js';
import type { TrainingItem, TrainingSummary } from './training-store.js';

const t = featureText('training');
const vertex = (point: Point | null) => (point ? pointToSgf(point) : t('pass'));

type Label = FeatureKey<'training'>;

type Evidence = Awaited<ReturnType<AnalysisReview['practiceSource']>>;
export type OpenTrainingRecord = (
  sgf: string,
  name: string,
  options: { locator: RecordLocator; signal: AbortSignal },
) => Promise<void>;

export function mountTraining(
  host: HTMLDetailsElement,
  open: OpenTrainingRecord,
  signal: AbortSignal,
  study: TeachingTarget,
) {
  host.innerHTML = `<summary data-training="title"></summary>
 <p data-training="help"></p>
 <p role="status" id="training-notice"></p>
 <div id="training-batch"></div><div class="training-workspace"><div class="training-selection">
 <div id="training-evidence"></div><div id="training-lines"></div>
 <div class="review-actions">
 <label><input type="checkbox" id="training-wrong"> <span data-training="wrong"></span></label>
 <label><span data-training="tag"></span> <input maxlength="40" id="training-tag"></label>
 <button class="button primary" type="button" id="training-add" data-training="add" disabled></button>
 <button class="button" type="button" id="training-edit" data-training="editApproval" hidden></button>
 <button class="button" type="button" id="training-compare" data-training="compare" hidden></button>
 <button class="button" type="button" id="training-discard" data-training="cancel" hidden></button></div>
 <div id="training-comparison"></div>
 </div><div class="training-library">
 <div id="training-paused" hidden><p id="training-saved-plan"></p><div class="review-actions"><button class="button primary" type="button" id="training-resume" data-training="resumeDaily"></button><button class="button" type="button" id="training-discard-daily" data-training="discardDaily"></button></div></div>
 <div class="review-actions" id="training-daily">
 <label><input type="checkbox" id="training-due" checked> <span data-training="dueNow"></span></label>
 <label><input type="checkbox" id="training-new" checked> <span data-training="untried"></span></label>
 <label><span data-training="tag"></span> <select id="training-filter"></select></label>
 <label><span data-training="limit"></span> <input type="number" id="training-limit" min="1" max="128" value="10"></label>
 <div id="training-plan" aria-live="polite"></div><button type="button" class="button primary" id="training-start" data-training="daily"></button></div>

 <div class="review-actions"><label><span data-training="sort"></span>
 <select id="training-sort">${['due', 'loss', 'failure', 'tags'].map((key) => '<option value="' + key + '" data-training="' + key + '"></option>').join('')}</select></label>
 <button class="button" type="button" id="training-refresh" data-training="refresh"></button></div>
 <div id="training-transfer"></div><div id="training-teaching"></div><ol id="training-list"></ol></div></div>
 <dialog id="training-dialog" aria-label="Personal training"><button type="button" class="button" id="training-close" data-training="close"></button>
 <button type="button" class="button" id="training-skip" hidden data-training="skip"></button>
 <p id="training-counter" aria-live="polite"></p>
 <div id="training-board"></div><p role="status" id="training-result"></p></dialog>`;
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>('#training-' + id)!;
  const add = find<HTMLButtonElement>('add'),
    wrong = find<HTMLInputElement>('wrong'),
    tag = find<HTMLInputElement>('tag'),
    sort = find<HTMLSelectElement>('sort');
  const dialog = find<HTMLDialogElement>('dialog'),
    lines = find('lines'),
    list = find('list');
  const listener = { signal };
  let owner: StudioTabTask | undefined,
    review: AnalysisReview | undefined,
    index = -1,
    measurement: AnalysisReviewMeasurement | undefined;
  let evidence: Evidence | undefined,
    items: TrainingSummary[] = [],
    view: PuzzleView | undefined;
  let version = 0,
    read = 0,
    busy = false,
    locale = '',
    digest = '',
    sgf = '';
  const current = () => Boolean(owner?.current() && host.open && !signal.aborted);
  const teaching = mountTeaching(
    find('teaching'),
    study,
    () => owner,
    () => items,
    current,
  );
  const transfer = mountTransfer(find('transfer'), () => items, current, refresh);
  const notice = (key?: Label) => {
    const status = find('notice');
    status.dataset.notice = key ?? '';
    status.textContent = key ? t(key) : '';
  };
  const edit = find<HTMLButtonElement>('edit'),
    compare = find<HTMLButtonElement>('compare'),
    discard = find<HTMLButtonElement>('discard'),
    comparison = find('comparison');
  let editing: TrainingItem | undefined;
  function stillListed(entry: TrainingItem) {
    return items.some(
      (item) =>
        item.id === entry.id && item.revision === entry.revision && item.digest === entry.digest,
    );
  }
  function invalidate() {
    comparison.replaceChildren();
  }
  function resetEdit() {
    editing = undefined;
    invalidate();
    enable();
  }
  for (const input of [lines, tag, wrong]) input.addEventListener('input', invalidate, listener);
  discard.addEventListener('click', () => void prepare(), listener);
  edit.addEventListener(
    'click',
    async () => {
      const data = evidence,
        entry = items.find((i) => i.id === data?.id),
        token = version;
      if (!entry || !data || !current() || busy) return;
      busy = true;
      enable();
      try {
        const full = await readTrainingItem(entry);
        if (token !== version || !current() || !stillListed(full)) return;
        const selected = matchApproval(full, data, digest);
        if (!selected) {
          notice('differentProof');
          return;
        }
        editing = full;
        tag.value = full.tag;
        wrong.checked = !!full.tree.children?.some((c) => c.id === 'played');
        for (const box of lines.querySelectorAll<HTMLInputElement>('input')) {
          const depth = selected.get(Number(box.value));
          box.checked = !!depth;
          answerLength(box).value = String(depth ?? 1);
        }
        notice();
      } catch {
        if (token === version) notice('error');
      } finally {
        busy = false;
        enable();
      }
    },
    listener,
  );
  const checked = () => Array.from(lines.querySelectorAll<HTMLInputElement>('input:checked'));
  function enable() {
    const selected = checked();
    const conflict =
      !!evidence &&
      selected.some(
        (input) =>
          vertex(evidence!.candidates[Number(input.value)]!.move) === vertex(evidence!.played.move),
      );
    if (conflict) wrong.checked = false;
    wrong.disabled = conflict;
    add.disabled = busy || !evidence || !selected.length || selected.length > 32;
    add.hidden = !!editing;
    edit.hidden = !!editing || !evidence || !items.some((i) => i.id === evidence?.id);
    edit.disabled = busy;
    compare.hidden = discard.hidden = !editing;
    compare.disabled = add.disabled;
  }
  let daily: DailySession | undefined;
  const skip = find<HTMLButtonElement>('skip'),
    start = find<HTMLButtonElement>('start'),
    filter = find<HTMLSelectElement>('filter');
  const limit = find<HTMLInputElement>('limit'),
    due = find<HTMLInputElement>('due'),
    untried = find<HTMLInputElement>('new');
  let savedDaily: DailyCheckpoint | null | undefined;
  let asOf = Date.now(),
    pending = false,
    epoch = 0;
  const resume = find<HTMLButtonElement>('resume'),
    discardDaily = find<HTMLButtonElement>('discard-daily');
  const options = () => ({
    due: due.checked,
    untried: untried.checked,
    tag: filter.value,
    limit: limit.valueAsNumber,
  });
  function dailyOptions() {
    const invalid = !limit.value || !limit.validity.valid || (!due.checked && !untried.checked);
    start.disabled = invalid || !!daily || pending;
    asOf = Date.now();
    const plan = invalid ? undefined : dailyPlan(items, options(), asOf);
    const report = find('plan');
    report.replaceChildren();
    if (plan) {
      const time = document.createElement('time');
      time.dateTime = new Date(asOf).toISOString();
      time.textContent = new Date(asOf).toLocaleString(getUiLocale());
      for (const [key, value] of [
        ['dueNow', plan.due],
        ['untried', plan.untried],
        ['excludedLimit', plan.excluded],
        ['dailyCount', plan.entries.length],
      ] as const) {
        const metric = document.createElement('span');
        const count = document.createElement('strong');
        count.textContent = String(value);
        metric.append(t(key) + ' ', count);
        if (key === 'excludedLimit' && value) metric.className = 'over-limit';
        report.append(metric);
      }
      report.append(time);
      start.classList.toggle('primary', plan.entries.length > 0);
      if (!plan.entries.length) {
        const empty = document.createElement('div');
        empty.textContent = t('noneDue');
        report.append(empty);
      }
    }
    find('paused').hidden = savedDaily === undefined || !!daily;
    let changed = !savedDaily;
    if (savedDaily) {
      try {
        resumeEntries(items, savedDaily);
      } catch {
        changed = true;
      }
    }
    resume.disabled = changed || pending;
    discardDaily.disabled = pending;
    find('saved-plan').textContent = changed
      ? t('staleDaily')
      : savedDaily
        ? [
            t('remaining') + ' ' + savedDaily.remaining.length,
            t('finished') + ' ' + savedDaily.completed,
            t('skip') + ' ' + savedDaily.skipped,
          ].join(' · ')
        : '';
    find('close').textContent = t(daily ? 'pauseDaily' : 'close');
  }
  find('daily').addEventListener('input', dailyOptions, listener);
  function endSession() {
    epoch++;
    pending = false;
    daily?.stop();
    daily = undefined;
    skip.hidden = true;
    find('counter').textContent = '';
    view?.dispose();
    view = undefined;
    if (dialog.open) dialog.close();
    dailyOptions();
  }
  async function advance(session: DailySession, task: StudioTabTask) {
    if (session !== daily || !task.current() || !current()) return;
    skip.disabled = true;
    view?.dispose();
    view = undefined;
    const entry = session.current;
    if (!entry) {
      endSession();
      const status = find('notice');
      const warning =
        status.dataset.notice === 'gradeRefreshFailed' || status.dataset.notice === 'blocked'
          ? status.textContent
          : '';
      status.textContent =
        t('finished') +
        ' ' +
        session.completed +
        ' / ' +
        session.total +
        ' · ' +
        t('skip') +
        ' ' +
        session.skipped +
        (warning ? ' · ' + warning : '');
      return;
    }
    try {
      const { item, sgf: saved } = await readTrainingSource(entry);
      if (session !== daily || !task.current() || !current()) return;
      find('counter').textContent =
        session.completed +
        session.skipped +
        1 +
        ' / ' +
        session.total +
        ' · ' +
        item.filename +
        ' #' +
        item.moveNumber +
        ' ' +
        item.tag;
      skip.hidden = false;
      play(item, saved, task, session);
      skip.disabled = false;
    } catch {
      if (session === daily) {
        endSession();
        notice('error');
        void refresh();
      }
    }
  }
  async function begin(mode: 'new' | 'resume' | 'discard') {
    const task = owner;
    if (!task?.current() || !current() || daily || pending || dialog.open) return;
    const expected = savedDaily;
    const token = ++epoch;
    const valid = () => epoch === token && task.current() && current();
    try {
      const session =
        mode === 'discard'
          ? undefined
          : new DailySession(
              items,
              options(),
              asOf,
              mode === 'resume' && expected ? expected : undefined,
            );
      if (session && !session.current) {
        notice('noneDue');
        return;
      }
      if (mode !== 'resume' && expected !== undefined && !window.confirm(t('replaceDaily'))) return;
      pending = true;
      dailyOptions();
      const next = session?.checkpoint;
      await claimDaily(expected, next, valid);
      if (!valid()) return;
      read++;
      savedDaily = next;
      notice();
      daily = session;
      if (session) await advance(session, task);
    } catch (error) {
      if (valid()) {
        notice(
          error instanceof DailyConflict
            ? 'staleDaily'
            : error instanceof DOMException && error.name === 'BlockedError'
              ? 'blocked'
              : 'retryTransfer',
        );
        await refresh();
      }
    } finally {
      if (valid()) {
        pending = false;
        dailyOptions();
      }
    }
  }
  start.addEventListener('click', () => void begin('new'), listener);
  resume.addEventListener('click', () => void begin('resume'), listener);
  discardDaily.addEventListener('click', () => void begin('discard'), listener);
  skip.addEventListener(
    'click',
    async () => {
      const session = daily,
        task = owner,
        entry = session?.current;
      if (!task || !session || !entry || skip.disabled) return;
      skip.disabled = true;
      try {
        const ok = await session.record(
          entry,
          () =>
            skipDaily(
              session.checkpoint!,
              entry,
              () => session === daily && task.current() && current(),
            ),
          'skip',
        );
        if (ok && session === daily) {
          savedDaily = session.checkpoint;
          await advance(session, task);
        }
      } catch {
        if (session === daily) {
          endSession();
          notice('error');
          void refresh();
        }
      }
    },
    listener,
  );
  const batch = mountBatch(find('batch'), current, () => items, refresh);
  function close() {
    const paused = !!daily;
    batch.reset();
    teaching.reset();
    transfer.reset();
    endSession();
    if (paused && current()) void refresh();
    if (editing) {
      resetEdit();
      tag.value = '';
      lines.querySelectorAll('input').forEach((box) => (box.checked = false));
      wrong.checked = false;
      enable();
    }
  }
  function action(text: string, run: () => Promise<void>) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = text;
    button.addEventListener('click', () => {
      const task = owner;
      button.disabled = true;
      void run()
        .catch(() => {
          if (task?.current()) notice('error');
        })
        .finally(() => {
          button.disabled = false;
        });
    });
    return button;
  }

  function describe(item: TrainingItem) {
    return [
      t('played') + vertex(item.played.move),
      t('recommendation') + vertex(item.recommendation.move),
      item.measured ? t('remeasured') : t('candidateLoss'),
      t('approved') +
        item.approved
          .map(
            (c) =>
              c.principalVariation.map(vertex).join(' → ') + ' (−' + c.scoreLoss.toFixed(2) + ')',
          )
          .join(', '),
      item.providerId,
      item.engine.engine,
      item.visits + ' / ' + item.limits.maxVisits + t('visits'),
      'SHA-256 · ' +
        [item.engine.executableSha256, item.engine.modelSha256, item.engine.configSha256].join(
          ' / ',
        ),
    ].join(' · ');
  }
  function createRow(item: TrainingSummary) {
    const li = document.createElement('li');
    const info = document.createElement('details');
    const summary = document.createElement('summary');
    const mismatch = item.filename === owner?.target.board.filename && item.digest !== digest;
    info.append(summary);
    li.append(info);
    if (mismatch) {
      const note = document.createElement('p');
      note.textContent = t('mismatch');
      li.append(note);
    }
    let loading = false;
    info.addEventListener('toggle', async () => {
      if (!info.open || info.childElementCount > 1 || loading) return;
      const task = owner;
      loading = true;
      try {
        const full = await readTrainingItem(item);
        if (!task?.current() || !current() || !li.isConnected || !info.open) return;
        const detail = document.createElement('p');
        detail.textContent = describe(full);
        info.append(detail);
      } catch {
        if (task?.current() && li.isConnected) notice('error');
      } finally {
        loading = false;
      }
    });
    const actions = document.createElement('div');
    actions.className = 'review-actions';
    actions.append(
      action(t('practice'), async () => {
        const task = owner;
        const { item: full, sgf: saved } = await readTrainingSource(item);
        if (task?.current() && current() && !dialog.open && !daily && !pending)
          play(full, saved, task);
      }),
      action(t('openSource'), async () => {
        const task = owner;
        const { item: full, sgf: saved } = await readTrainingSource(item);
        if (!task?.current() || !current()) return;
        const controller = task.target.board.controller;
        if (item.digest === digest) {
          const node = recordNodeAt(controller.getState().record, full.locator);
          if (!node || !controller.goTo(node.id).ok) throw Error('Unavailable position');
        } else if (!mismatch || window.confirm(t('mismatch') + ' ' + t('openCopy')))
          await open(saved, item.filename, { locator: full.locator, signal: task.signal });
      }),
      action(t('delete'), async () => {
        if (!window.confirm(t('confirmDelete'))) return;
        const task = owner;
        await changeTraining(item, 'delete', () => !!task?.current() && current());
        if (task?.current()) await refresh();
      }),
    );
    li.append(actions);

    return { li, summary, mismatch, info, revision: item.revision, locale: getUiLocale() };
  }
  const rows = new Map<string, ReturnType<typeof createRow>>();
  function renderList() {
    enable();
    const selectedTag = filter.value;
    const tags = [...new Set(items.map((i) => i.tag).filter(Boolean))].sort();
    const options = JSON.stringify([t('allTags'), ...tags]);
    if (filter.dataset.options !== options) {
      filter.dataset.options = options;
      filter.replaceChildren(
        new Option(t('allTags'), ''),
        ...tags.map((tag) => new Option(tag, tag)),
      );
    }
    if (tags.includes(selectedTag)) filter.value = selectedTag;
    dailyOptions();
    const lang = getUiLocale();
    const date = new Intl.DateTimeFormat(lang);
    const collator = sort.value === 'tags' ? new Intl.Collator(lang) : undefined;
    const now = Date.now();
    const sorted = items.slice().sort((a, b) => {
      if (sort.value === 'failure')
        return (b.progress?.lastFailure ?? -1) - (a.progress?.lastFailure ?? -1);
      if (collator) return collator.compare(a.tag, b.tag);
      if (sort.value === 'loss') return b.loss - a.loss;
      return (a.progress?.due ?? 0) - (b.progress?.due ?? 0);
    });
    const ids = new Set(items.map((item) => item.id));
    for (const [id, row] of rows)
      if (!ids.has(id)) {
        row.li.remove();
        rows.delete(id);
      }
    if (!sorted.length) {
      list.textContent = t('empty');
      return;
    }
    if (!rows.size) list.replaceChildren();
    const focus = document.activeElement;
    const focused = focus instanceof HTMLElement && list.contains(focus) ? focus : undefined;
    let cursor = list.firstElementChild;
    for (const item of sorted) {
      let row = rows.get(item.id);
      const mismatch = item.filename === owner?.target.board.filename && item.digest !== digest;
      if (
        !row ||
        row.revision !== item.revision ||
        row.locale !== lang ||
        row.mismatch !== mismatch
      ) {
        const old = row;
        row = createRow(item);
        if (old) {
          if (cursor === old.li) cursor = row.li;
          old.li.replaceWith(row.li);
          row.info.open = old.info.open;
        }
        rows.set(item.id, row);
      }
      const due = item.progress?.due;
      const failure = item.progress?.lastFailure;
      const schedule = [
        item.tag,
        t('stage') + (item.progress?.stage ?? 0),
        due && due > now ? date.format(due) : t('dueNow'),
        failure !== undefined ? t('failure') + ' ' + date.format(failure) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const source = item.filename + ' · #' + item.moveNumber;
      const loss = '−' + item.loss.toFixed(2);
      if (row.summary.textContent !== source + ' ' + loss + ' ' + schedule) {
        const name = document.createElement('span');
        name.textContent = source;
        const score = document.createElement('strong');
        score.textContent = loss;
        const progress = document.createElement('span');
        progress.textContent = schedule;
        row.summary.replaceChildren(name, ' ', score, ' ', progress);
      }
      if (row.li === cursor) cursor = cursor.nextElementSibling;
      else if (row.li.parentElement === list && typeof list.moveBefore === 'function')
        list.moveBefore(row.li, cursor);
      else list.insertBefore(row.li, cursor);
    }
    if (focused?.isConnected && document.activeElement !== focused)
      focused.focus({ preventScroll: true });
  }
  async function refresh(grade?: { before: TrainingItem; saved: TrainingItem }) {
    const token = ++read,
      task = owner;
    if (!task?.current() || !current()) return;
    try {
      const text = sgf || serializeSgf(task.target.board.controller.getState().record);
      const [{ entries, saved }, hash] = await Promise.all([
        dailyLibrary(),
        digest || sourceDigest(text),
      ]);
      if (!task.current() || !current() || read !== token) return;
      items = entries;
      savedDaily = saved;
      sgf = text;
      digest = hash;
      batch.sync();
      if (editing && !stillListed(editing)) void prepare();
      renderList();
    } catch (error) {
      if (!task.current() || !current() || read !== token) return;
      // A failed read cannot undo a committed grade. Only replace its original revision.
      if (grade && stillListed(grade.before)) {
        items = items.map((row) => (row.id === grade.before.id ? summary(grade.saved) : row));
        renderList();
      }
      notice(
        error instanceof DOMException && error.name === 'BlockedError'
          ? 'blocked'
          : grade
            ? 'gradeRefreshFailed'
            : 'error',
      );
    }
  }
  function play(item: TrainingItem, saved: string, task: StudioTabTask, session?: DailySession) {
    const entry = session?.current;
    const message = find('result');
    message.textContent = '';
    let recorded = false;
    view = mountPuzzle(find('board'), {
      locale: getUiLocale(),
      definition: {
        schemaVersion: 'banora.puzzle/v1',
        id: item.id,
        title: item.filename.slice(0, 200),
        prompt: t('prompt'),
        sgf: saved,
        initial: item.locator,
        rules: item.rules,
        tree: item.tree,
      },
      onEvent(event) {
        if (
          recorded ||
          !task.current() ||
          event.type !== 'answer' ||
          event.state.status === 'active'
        )
          return;
        recorded = true;
        const active = view;
        const outcome = event.state.status;
        if (session && entry) {
          skip.disabled = true;
          let saved: TrainingItem | undefined;
          void session
            .record(entry, async () => {
              saved = await changeTraining(
                item,
                outcome,
                () => session === daily && task.current() && current(),
                session.checkpoint,
              );
            })
            .then(
              (ok) => {
                if (!ok || daily !== session || !task.current()) return;
                savedDaily = session.checkpoint;
                void refresh(saved ? { before: item, saved } : undefined).then(() =>
                  advance(session, task),
                );
              },
              () => {
                if (session === daily) {
                  endSession();
                  notice('error');
                  void refresh();
                }
              },
            );
          return;
        }
        void changeTraining(item, outcome, () => task.current() && !signal.aborted).then(
          (saved) => {
            if (!task.current()) return;
            if (active === view) message.textContent = t('attempt');
            void refresh(saved ? { before: item, saved } : undefined);
          },
          () => {
            if (task.current()) {
              notice('error');
              if (active === view) message.textContent = t('error');
            }
          },
        );
      },
    });
    if (!dialog.open) dialog.showModal();
  }
  async function prepare() {
    const token = ++version;
    evidence = undefined;
    resetEdit();
    lines.replaceChildren();
    wrong.checked = false;
    tag.value = '';
    notice();
    enable();
    find('evidence').textContent = t('choose');
    if (!review || !current() || index < 0 || !review.engine) return;
    const move = review.moves.find((m) => m.positionIndex === index);
    if (!(measurement?.scoreLoss || move?.scoreLoss)) return;
    try {
      const data = await review.practiceSource(index, measurement);
      if (token !== version || !current()) return;
      evidence = data;
      showLines(data, find('evidence'), lines);
      enable();
    } catch {
      if (token === version) notice('error');
    }
  }
  function showComparison(old: TrainingItem, next: TrainingItem, valid: () => boolean) {
    invalidate();
    const changed = canonical(old.tree) !== canonical(next.tree);
    for (const [title, item] of [
      [t('currentApproval'), old],
      [t('proposed'), next],
    ] as const) {
      const line = document.createElement('p');
      line.textContent = [
        title,
        item.tag,
        describe(item),
        t('played') +
          vertex(item.played.move) +
          ' · ' +
          (item.tree.children?.some((c) => c.id === 'played') ? t('wrong') : t('notWrong')),
      ]
        .filter(Boolean)
        .join(' · ');
      comparison.append(line);
    }
    const apply = document.createElement('button');
    apply.id = 'training-confirm';
    apply.type = 'button';
    apply.className = 'button';
    apply.textContent = changed ? t('resetProgress') : t('saveTag');
    const active = () => valid() && editing === old && apply.isConnected;
    let backedUp = false;
    if (changed) {
      const info = document.createElement('p');
      info.textContent = t('privacy') + ' · 1 SGF · ' + old.sourceBytes + ' B';
      const backup = action(t('previousBackup'), async () =>
        transfer.backupOne(old, active, () => {
          backedUp = true;
          apply.disabled = false;
          apply.focus();
        }),
      );
      backup.id = 'training-previous';
      comparison.append(info, backup);
    }
    apply.disabled = changed || next.tag === old.tag;
    apply.onclick = async () => {
      if (!active() || busy || apply.disabled || (changed && !window.confirm(t('confirmReset'))))
        return;
      busy = true;
      apply.disabled = true;
      enable();
      try {
        await reviseTraining(old, next, backedUp, active);
        if (active()) {
          resetEdit();
          notice('saved');
          await refresh();
        }
      } catch {
        if (active()) {
          notice('error');
          invalidate();
        }
      } finally {
        busy = false;
        enable();
      }
    };
    comparison.append(apply);
  }
  async function save() {
    const data = evidence,
      task = owner,
      token = version;
    if (!data || !task?.current() || !current() || busy) return;
    const valid = () => token === version && task.current() && current();
    busy = true;
    enable();
    try {
      const text = sgf || serializeSgf(task.target.board.controller.getState().record);
      const source = new Blob([text]);
      const candidates = readLines(data, lines);
      const puzzle = createPracticePuzzle(
        {
          id: data.id,
          title: 'Practice',
          prompt: '',
          sgf: text,
          initial: data.locator,
          rules: data.rules,
        },
        candidates.map((c) => c.principalVariation),
        wrong.checked ? data.played.move : undefined,
      );
      const { candidates: all, ...proof } = data;
      const recommendation = all.find((c) => c.scoreLoss === 0);
      if (!recommendation) throw Error('Missing recommendation');
      const item: TrainingItem = {
        ...proof,
        filename: task.target.board.filename,
        tag: tag.value.trim(),
        approved: candidates,
        recommendation,
        tree: puzzle.tree,
        revision: crypto.randomUUID(),
        sourceBytes: source.size,
        digest: digest || (await sourceDigest(text)),
      };
      if (!valid()) return;
      if (editing) {
        showComparison(editing, item, valid);
        return;
      }
      const status = await addTraining(item, source, valid);
      if (valid()) {
        notice(status);
        await refresh();
      }
    } catch {
      if (valid()) notice('error');
    } finally {
      busy = false;
      enable();
    }
  }
  function update(
    task: StudioTabTask | undefined,
    source: AnalysisReview | undefined,
    position: number,
    estimate: AnalysisReviewMeasurement | undefined,
    blocked: boolean,
    choices: BatchMove[],
  ) {
    const translated = locale !== getUiLocale();
    if (translated) {
      locale = getUiLocale();
      teaching.translate();
      transfer.translate();
      for (const el of host.querySelectorAll<HTMLElement>('[data-training]'))
        el.textContent = t(el.dataset.training as Label);
    }
    const changed = owner !== task;
    if (changed) {
      close();
      owner = task;
      read++;
      items = [];
      savedDaily = undefined;
      dailyOptions();
      rows.clear();
      list.replaceChildren();
      digest = sgf = '';
      if (current()) void refresh();
    }
    const next = blocked ? undefined : source;
    batch.update(task, next, choices);
    if (
      changed ||
      translated ||
      review !== next ||
      index !== position ||
      measurement !== estimate
    ) {
      review = next;
      index = position;
      measurement = estimate;
      void prepare();
      if (translated && current()) renderList();
    }
  }
  host.addEventListener(
    'toggle',
    () => {
      void prepare();
      if (host.open) void refresh();
      else close();
    },
    listener,
  );
  lines.addEventListener('change', enable, listener);
  sort.addEventListener('change', renderList, listener);
  find('refresh').addEventListener(
    'click',
    () => {
      notice();
      void refresh();
    },
    listener,
  );
  find('close').addEventListener('click', close, listener);
  dialog.addEventListener('cancel', close, listener);
  compare.addEventListener('click', () => void save(), listener);
  add.addEventListener('click', () => void save(), listener);
  signal.addEventListener('abort', close, { once: true });
  return { update, close };
}
