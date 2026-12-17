import type { AnalysisReview, AnalysisReviewMeasurement } from '@0disoft/banora/analysis';
import { createPracticePuzzle } from '@0disoft/banora/puzzle';
import { mountPuzzle } from '@0disoft/banora/puzzle-view';
import type { PuzzleView } from '@0disoft/banora/puzzle-view';
import { pointToSgf, serializeSgf, recordNodeAt } from '@0disoft/banora/sgf';
import type { RecordLocator } from '@0disoft/banora/sgf';
import type { Point } from '@0disoft/banora/core';
import { getUiLocale } from '../ui-language.js';
import type { StudioTabTask } from './workspace.js';
import {
  addTraining,
  changeTraining,
  listTraining,
  readTrainingSource,
  sourceDigest,
} from './training-store.js';
import type { TrainingItem } from './training-store.js';

const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
const vertex = (point: Point | null) => (point ? pointToSgf(point) : t('Pass', '패스'));
const labels = {
  title: ['Personal training', '개인 훈련'],
  help: [
    'Select a mistake on the timeline. Approve each correct line in SGF coordinates. Saving keeps a local copy of the whole SGF, including comments.',
    '복기 목록에서 실수를 선택한 뒤 SGF 좌표로 표시된 정답 수순을 각각 승인하세요. 저장하면 주석을 포함한 전체 SGF 사본을 이 브라우저에 보관합니다.',
  ],
  tag: ['Tag', '태그'],
  add: ['Approve and save', '승인하고 저장'],
  wrong: ['Grade the recorded move as incorrect', '실전 착수를 오답으로 채점'],
  sort: ['Sort', '정렬'],
  due: ['Due date', '복습 예정일'],
  loss: ['Largest loss', '손실 큰 순'],
  failure: ['Latest failure', '최근 실패'],
  tags: ['Tag', '태그순'],
  refresh: ['Refresh', '새로고침'],
  close: ['Close', '닫기'],
  saved: ['Saved for practice.', '개인 훈련에 저장했습니다.'],
  duplicate: ['Already saved.', '이미 등록한 실수입니다.'],
  full: ['Training storage limit reached.', '개인 훈련 저장 한도에 도달했습니다.'],
  error: [
    'Could not verify or save the item. Refresh and try again.',
    '출처 확인이나 저장에 실패했습니다. 새로고침 후 다시 시도하세요.',
  ],
  choose: [
    'Select a verified mistake with a positive loss.',
    '출처가 확인된 손실이 있는 실수를 선택하세요.',
  ],
  empty: ['No saved mistakes yet.', '저장한 실수가 없습니다.'],
  mismatch: [
    'Source mismatch. Practice uses the saved copy.',
    '원본 불일치. 저장한 사본으로 훈련합니다.',
  ],
} as const;
type Label = keyof typeof labels;
const label = (key: Label) => t(labels[key][0], labels[key][1]);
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
) {
  host.innerHTML = `<summary data-training="title"></summary>
 <p data-training="help"></p>
 <div id="training-evidence"></div><div id="training-lines"></div>
 <div class="review-actions">
 <label><input type="checkbox" id="training-wrong"> <span data-training="wrong"></span></label>
 <label><span data-training="tag"></span> <input maxlength="40" id="training-tag"></label>
 <button class="button" type="button" id="training-add" data-training="add" disabled></button></div>
 <p role="status" id="training-notice"></p>
 <div class="review-actions"><label><span data-training="sort"></span>
 <select id="training-sort">${['due', 'loss', 'failure', 'tags'].map((key) => '<option value="' + key + '" data-training="' + key + '"></option>').join('')}</select></label>
 <button class="button" type="button" id="training-refresh" data-training="refresh"></button></div>
 <ol id="training-list"></ol>
 <dialog id="training-dialog" aria-label="Personal training"><button type="button" class="button" id="training-close" data-training="close"></button>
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
    items: TrainingItem[] = [],
    view: PuzzleView | undefined;
  let version = 0,
    read = 0,
    busy = false,
    locale = '',
    digest = '',
    sgf = '';
  const current = () => Boolean(owner?.current() && host.open && !signal.aborted);
  const notice = (key?: Label) => {
    find('notice').textContent = key ? label(key) : '';
  };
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
  }
  function close() {
    view?.dispose();
    view = undefined;
    if (dialog.open) dialog.close();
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
  function renderList() {
    list.replaceChildren();
    const sorted = items.slice().sort((a, b) => {
      if (sort.value === 'failure')
        return (b.progress?.lastFailure ?? -1) - (a.progress?.lastFailure ?? -1);
      if (sort.value === 'tags') return a.tag.localeCompare(b.tag);
      if (sort.value === 'loss') return b.loss - a.loss;
      return (a.progress?.due ?? 0) - (b.progress?.due ?? 0);
    });
    if (!sorted.length) list.textContent = label('empty');
    for (const item of sorted) {
      const li = document.createElement('li');
      const info = document.createElement('details'),
        summary = document.createElement('summary');
      const due = item.progress?.due;
      summary.textContent = [
        item.filename,
        '#' + item.moveNumber,
        '−' + item.loss.toFixed(2),
        item.tag,
        t('Stage ', '단계 ') + (item.progress?.stage ?? 0),
        due && due > Date.now()
          ? new Date(due).toLocaleDateString(getUiLocale())
          : t('Due now', '지금 복습'),
      ]
        .filter(Boolean)
        .join(' · ');
      const detail = document.createElement('p');
      detail.textContent = [
        t('Played ', '실전 ') + vertex(item.played.move),
        t('Recommendation ', '추천 ') + vertex(item.recommendation.move),
        item.measured ? t('Remeasured', '재측정') : t('Candidate loss', '후보 손실'),
        t('Approved ', '승인 ') +
          item.approved
            .map(
              (c) =>
                c.principalVariation.map(vertex).join(' → ') + ' (−' + c.scoreLoss.toFixed(2) + ')',
            )
            .join(', '),
        item.providerId,
        item.engine.engine,
        item.visits + ' / ' + item.limits.maxVisits + t(' visits', '회'),
        'SHA-256 · ' +
          [item.engine.executableSha256, item.engine.modelSha256, item.engine.configSha256].join(
            ' / ',
          ),
      ].join(' · ');
      info.append(summary, detail);
      li.append(info);
      const mismatch = item.filename === owner?.target.board.filename && item.digest !== digest;
      if (mismatch) {
        const note = document.createElement('p');
        note.textContent = label('mismatch');
        li.append(note);
      }
      const actions = document.createElement('div');
      actions.className = 'review-actions';
      actions.append(
        action(t('Practice', '훈련'), async () => {
          const task = owner;
          const saved = await readTrainingSource(item);
          if (task?.current() && current() && !dialog.open) play(item, saved, task);
        }),
        action(t('Open source', '원본 열기'), async () => {
          const task = owner;
          const saved = await readTrainingSource(item);
          if (!task?.current() || !current()) return;
          const controller = task.target.board.controller;
          if (item.digest === digest) {
            const node = recordNodeAt(controller.getState().record, item.locator);
            if (!node || !controller.goTo(node.id).ok) throw Error('Unavailable position');
          } else if (
            !mismatch ||
            window.confirm(label('mismatch') + ' ' + t('Open saved copy?', '저장한 사본을 열까요?'))
          )
            await open(saved, item.filename, { locator: item.locator, signal: task.signal });
        }),
        action(t('Delete', '삭제'), async () => {
          if (
            !window.confirm(
              t('Delete this mistake and its practice history?', '실수와 훈련 기록을 삭제할까요?'),
            )
          )
            return;
          const task = owner;
          await changeTraining(item, 'delete', () => !!task?.current() && current());
          if (task?.current()) await refresh();
        }),
      );
      li.append(actions);
      list.append(li);
    }
  }
  async function refresh() {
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
      renderList();
    } catch {
      if (task.current() && read === token) notice('error');
    }
  }
  function play(item: TrainingItem, saved: string, task: StudioTabTask) {
    const message = find('result');
    message.textContent = '';
    let recorded = false;
    view = mountPuzzle(find('board'), {
      locale: getUiLocale(),
      definition: {
        schemaVersion: 'banora.puzzle/v1',
        id: item.id,
        title: item.filename.slice(0, 200),
        prompt: t('Play the approved line.', '승인된 수순을 두세요.'),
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
        void changeTraining(item, event.state.status, () => task.current() && !signal.aborted).then(
          () => {
            if (!task.current()) return;
            if (active === view)
              message.textContent = t(
                'Attempt recorded. Reopen for a new attempt.',
                '기록했습니다. 새 시도는 다시 열어 시작하세요.',
              );
            void refresh();
          },
          () => {
            if (task.current()) {
              notice('error');
              if (active === view) message.textContent = label('error');
            }
          },
        );
      },
    });
    dialog.showModal();
  }
  async function prepare() {
    const token = ++version;
    evidence = undefined;
    lines.replaceChildren();
    wrong.checked = false;
    tag.value = '';
    notice();
    enable();
    find('evidence').textContent = label('choose');
    if (!review || !current() || index < 0 || !review.engine) return;
    const move = review.moves.find((m) => m.positionIndex === index);
    if (!(measurement?.scoreLoss || move?.scoreLoss)) return;
    try {
      const data = await review.practiceSource(index, measurement);
      if (token !== version || !current()) return;
      evidence = data;
      find('evidence').textContent =
        t('Recorded move', '실전 착수') +
        ' ' +
        vertex(data.played.move) +
        ' · −' +
        data.loss.toFixed(2) +
        ' · ' +
        data.engine.engine +
        ' · ' +
        t('Recommendation ', '추천 ') +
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
        depth.setAttribute(
          'aria-label',
          t('Approved length', '승인 수순 길이') + ' ' + vertex(candidate.move),
        );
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
            t(' visits', '회') +
            ' · ' +
            t('Black lead ', '흑 기준 ') +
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
      for (const el of host.querySelectorAll<HTMLElement>('[data-training]'))
        el.textContent = label(el.dataset.training as Label);
    }
    const changed = owner !== task;
    if (changed) {
      close();
      owner = task;
      read++;
      items = [];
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
  find('refresh').addEventListener('click', () => void refresh(), listener);
  find('close').addEventListener('click', close, listener);
  dialog.addEventListener('cancel', close, listener);
  add.addEventListener('click', () => void save(), listener);
  signal.addEventListener('abort', close, { once: true });
  return { update, close };
}
