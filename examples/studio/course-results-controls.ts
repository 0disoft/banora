import { COURSE_RESULTS_LIMITS, isCourseLearnerId } from '@0disoft/banora/course';
import type { CourseResultLearner, CourseResultsReport } from '@0disoft/banora/course';
import { getUiLocale } from '../ui-language.js';

const text = {
  title: ['Learner submissions', '학습 진도 제출'],
  learner: ['Learner label', '학습자 이름표'],
  add: ['Add learner', '학습자 추가'],
  select: ['Selected learner', '선택한 학습자'],
  files: ['Add progress files', '진도 파일 추가'],
  remove: ['Remove learner', '학습자 제거'],
  report: ['Compare submissions', '제출 결과 대조'],
  download: ['Download results', '결과 다운로드'],
  label: ['Provide a unique learner label.', '중복되지 않는 학습자 이름표를 입력하세요.'],
  limit: ['The submission limits have been reached.', '제출 한도에 도달했습니다.'],
  accepted: ['Accepted', '가져옴'],
  historical: ['Previous progress', '이전 진도'],
  'other-assignment': ['Other assignment', '다른 과제'],
  'other-edition': ['Other edition', '다른 판본'],
  'other-course': ['Other course or edition', '다른 교재 또는 판본'],
  invalid: ['Unreadable progress file', '읽을 수 없는 진도 파일'],
  matched: ['Matched', '일치한 기록'],
  changed: ['Different grading in earlier submission', '채점이 달라진 이전 기록'],
  unattempted: ['No matching attempts', '일치하는 풀이 없음'],
  removed: ['Removed puzzles with progress', '진도가 있는 삭제된 문제'],
  correct: ['Correct', '정답'],
  incorrect: ['Incorrect', '오답'],
  hints: ['Hints', '힌트'],
} as const;
type Label = keyof typeof text;
const translate = (key: Label) => text[key][getUiLocale() === 'ko' ? 1 : 0];

export function attachCourseResults(
  panel: HTMLDetailsElement,
  calculate: (learners: readonly CourseResultLearner[]) => void,
  download: (report: CourseResultsReport) => void,
  signal: AbortSignal,
) {
  panel.innerHTML =
    '<summary data-results="title"></summary>' +
    '<div class="course-actions"><label class="course-field"><span data-results="learner"></span>' +
    '<input id="course-results-name"></label><button type="button" class="button" id="course-results-add" data-results="add"></button></div>' +
    '<div class="course-actions"><label class="course-field"><span data-results="select"></span>' +
    '<select id="course-results-learners"></select></label>' +
    '<button type="button" class="button" id="course-results-choose" data-results="files"></button>' +
    '<input type="file" id="course-results-files" accept=".json,application/json" multiple hidden>' +
    '<button type="button" class="button" id="course-results-remove" data-results="remove"></button></div>' +
    '<div class="course-actions"><button type="button" class="button" id="course-results-run" data-results="report"></button>' +
    '<button type="button" class="button" id="course-results-download" data-results="download"></button></div>' +
    '<p id="course-results-status" role="status"></p><ol id="course-results-submissions"></ol>' +
    '<ul id="course-results-puzzles"></ul>';
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    panel.querySelector<T>('#course-results-' + id)!;
  const name = find<HTMLInputElement>('name');
  name.maxLength = COURSE_RESULTS_LIMITS.learnerId;
  const learners = find<HTMLSelectElement>('learners');
  const files = find<HTMLInputElement>('files');
  const roster = new Map<string, readonly File[]>();
  let report: CourseResultsReport | undefined;
  let notice: Label | undefined;
  let available = false;
  let busy = false;
  const event = { signal };
  const on = (id: string, fn: () => void) => find(id).addEventListener('click', fn, event);
  function list(id: string, rows: readonly string[]) {
    find(id).replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement('li');
        item.textContent = row;
        return item;
      }),
    );
  }
  function render() {
    for (const element of panel.querySelectorAll<HTMLElement>('[data-results]'))
      element.textContent = translate(element.dataset.results as Label);
    const selected = learners.value;
    learners.replaceChildren(
      ...Array.from(roster, ([id, entries]) => new Option(id + ' (' + entries.length + ')', id)),
    );
    if (roster.has(selected)) learners.value = selected;
    const active = learners.value;
    const row = report?.learners.find(({ id }) => id === active);
    const status = notice
      ? translate(notice)
      : row
        ? translate('removed') + ' · ' + row.removed
        : '';
    const history = row?.historical;
    find('status').textContent = history?.items
      ? [
          status,
          translate('historical'),
          `${translate('correct')} ${history.correct}`,
          `${translate('incorrect')} ${history.incorrect}`,
          `${translate('hints')} ${history.hints}`,
        ].join(' · ')
      : status;
    list('submissions', row?.submissions.map(translate) ?? []);
    list(
      'puzzles',
      row?.results.map(({ status, correct, incorrect, hints }, index) => {
        const puzzle = report!.puzzles[index]!;
        return [
          puzzle.chapterTitle + ' / ' + puzzle.title,
          translate(status),
          translate('correct') + ' ' + correct,
          translate('incorrect') + ' ' + incorrect,
          translate('hints') + ' ' + hints,
        ].join(' · ');
      }) ?? [],
    );
    name.disabled = busy || !available;
    learners.disabled = busy || !available || !roster.size;
    for (const [id, disabled] of [
      ['add', !available],
      ['choose', !active || !available],
      ['remove', !active || !available],
      ['run', !roster.size || !available],
      ['download', !report],
    ] as const)
      find<HTMLButtonElement>(id).disabled = busy || disabled;
  }
  function invalidate() {
    report = undefined;
    notice = undefined;
    render();
  }
  on('add', () => {
    const id = name.value.trim();
    if (!isCourseLearnerId(id) || roster.has(id)) notice = 'label';
    else if (roster.size >= COURSE_RESULTS_LIMITS.learners) notice = 'limit';
    else {
      roster.set(id, []);
      name.value = '';
      invalidate();
      learners.value = id;
    }
    render();
  });
  on('choose', () => files.click());
  files.addEventListener(
    'change',
    () => {
      const active = learners.value;
      const existing = roster.get(active);
      const picked = Array.from(files.files ?? []);
      files.value = '';
      if (busy || !available || !existing || !picked.length) return;
      const total = [...roster.values()]
        .flat()
        .concat(picked)
        .reduce((sum, file) => sum + file.size, 0);
      if (
        existing.length + picked.length > COURSE_RESULTS_LIMITS.perLearner ||
        total > COURSE_RESULTS_LIMITS.bytes
      ) {
        notice = 'limit';
        render();
        return;
      }
      roster.set(active, [...existing, ...picked]);
      invalidate();
    },
    event,
  );
  learners.addEventListener('change', render, event);
  on('remove', () => {
    roster.delete(learners.value);
    invalidate();
  });
  on('run', () => calculate(Array.from(roster, ([id, submissions]) => ({ id, submissions }))));
  on('download', () => {
    if (report) download(report);
  });
  return {
    render,
    invalidate,
    update(ready: boolean, working: boolean) {
      if (available === ready && busy === working) return;
      available = ready;
      busy = working;
      render();
    },
    show(value: CourseResultsReport) {
      report = value;
      notice = undefined;
      render();
    },
    reset() {
      roster.clear();
      name.value = '';
      files.value = '';
      panel.open = false;
      invalidate();
    },
  };
}
