import { mountTeaching } from './training-teaching.js';
import type { TeachingTarget } from './training-teaching.js';
import { matchApproval } from './training-approval.js';
import { summary } from './training-database.js';
import { DailySession } from './training-session.js';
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
  listTraining,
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
 <div class="training-workspace"><div class="training-selection">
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
 <div class="review-actions" id="training-daily">
 <label><input type="checkbox" id="training-due" checked> <span data-training="dueNow"></span></label>
 <label><input type="checkbox" id="training-new" checked> <span data-training="untried"></span></label>
 <label><span data-training="tag"></span> <select id="training-filter"></select></label>
 <label><span data-training="limit"></span> <input type="number" id="training-limit" min="1" max="128" value="10"></label>
 <button type="button" class="button primary" id="training-start" data-training="daily"></button></div>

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
          box.parentElement!.querySelector('select')!.value = String(depth ?? 1);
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
  function dailyOptions() {
    start.disabled =
      !limit.value || !limit.validity.valid || (!due.checked && !untried.checked) || !!daily;
  }
  find('daily').addEventListener('input', dailyOptions, listener);
  function endSession() {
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
        session.entries.length +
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
        session.entries.length +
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
      }
    }
  }
  start.addEventListener(
    'click',
    () => {
      const task = owner;
      if (!task?.current() || !current() || start.disabled || dialog.open) return;
      const session = new DailySession(items, {
        due: due.checked,
        untried: untried.checked,
        tag: filter.value,
        limit: limit.valueAsNumber,
      });
      if (!session.current) {
        notice('noneDue');
        return;
      }
      notice();
      daily = session;
      dailyOptions();
      void advance(session, task);
    },
    listener,
  );
  skip.addEventListener(
    'click',
    () => {
      const session = daily,
        task = owner,
        entry = session?.current;
      if (task && session && entry && !skip.disabled && session.skip(entry))
        void advance(session, task);
    },
    listener,
  );
  function close() {
    teaching.reset();
    transfer.reset();
    endSession();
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
        if (task?.current() && current() && !dialog.open && !daily) play(full, saved, task);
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
      const caption = [
        item.filename,
        '#' + item.moveNumber,
        '−' + item.loss.toFixed(2),
        item.tag,
        t('stage') + (item.progress?.stage ?? 0),
        due && due > now ? date.format(due) : t('dueNow'),
        failure !== undefined ? t('failure') + ' ' + date.format(failure) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (row.summary.textContent !== caption) row.summary.textContent = caption;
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
      const [entries, hash] = await Promise.all([listTraining(), digest || sourceDigest(text)]);
      if (!task.current() || !current() || read !== token) return;
      items = entries;
      sgf = text;
      digest = hash;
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
              );
            })
            .then(
              (ok) => {
                if (!ok || daily !== session || !task.current()) return;
                void refresh(saved ? { before: item, saved } : undefined).then(() =>
                  advance(session, task),
                );
              },
              () => {
                if (session === daily) {
                  endSession();
                  notice('error');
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
      find('evidence').textContent =
        t('recordedMove') +
        ' ' +
        vertex(data.played.move) +
        ' · −' +
        data.loss.toFixed(2) +
        ' · ' +
        data.engine.engine +
        ' · ' +
        t('recommendation') +
        vertex(data.candidates.find((c) => c.scoreLoss === 0)!.move);
      data.candidates.forEach((candidate, i) => {
        if (!candidate.visits) return;
        const row = document.createElement('label'),
          box = document.createElement('input');
        box.type = 'checkbox';
        box.value = String(i);
        const pv = candidate.principalVariation.length
          ? candidate.principalVariation.slice(0, 31)
          : [candidate.move];
        const depth = document.createElement('select');
        depth.setAttribute('aria-label', t('approvedLength') + ' ' + vertex(candidate.move));
        for (let n = 1; n <= pv.length; n++)
          depth.add(new Option(pv.slice(0, n).map(vertex).join(' → '), String(n)));
        row.append(
          box,
          ' ' +
            vertex(candidate.move) +
            ' · −' +
            candidate.scoreLoss.toFixed(2) +
            ' · ' +
            candidate.visits +
            t('visits') +
            ' · ' +
            t('blackLead') +
            candidate.scoreLeadBlack.toFixed(2) +
            ' ',
          depth,
        );
        lines.append(row);
      });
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
      const candidates = checked().map((box) => {
        const candidate = data.candidates[Number(box.value)]!;
        const depth = Number(box.parentElement!.querySelector('select')!.value);
        return {
          ...candidate,
          principalVariation: candidate.principalVariation.length
            ? candidate.principalVariation.slice(0, depth)
            : [candidate.move],
        };
      });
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
      rows.clear();
      list.replaceChildren();
      digest = sgf = '';
      if (current()) void refresh();
    }
    const next = blocked ? undefined : source;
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
