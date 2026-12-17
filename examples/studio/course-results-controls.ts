import {
  COURSE_ASSIGNMENT_LIMITS,
  COURSE_RESULTS_LIMITS,
  isCourseLearnerId,
  isCourseLineage,
} from '@0disoft/banora/course';
import type {
  CourseAssignmentInput,
  CourseAssignmentReport,
  CourseResultLearner,
  CourseResultsReport,
} from '@0disoft/banora/course';
import { mountRoster } from './course-roster.js';
import { mountCourseClass } from './course-class.js';
import type { Supplement } from './course-class.js';
import { getUiLocale } from '../ui-language.js';

const text = {
  removeFile: ['Remove submission', '제출 파일 삭제'],
  title: ['Learner submissions', '학습 진도 제출'],
  learner: ['Learner label', '학습자 이름표'],
  add: ['Add learner', '학습자 추가'],
  select: ['Selected learner', '선택한 학습자'],
  files: ['Add progress files', '진도 파일 추가'],
  remove: ['Remove learner', '학습자 제거'],
  report: ['Compare submissions', '제출 결과 대조'],
  download: ['Download results', '결과 다운로드'],
  assignmentChoose: ['Add published course files', '발행한 교재 파일 추가'],
  assignmentId: ['Assignment ID override (optional)', '과제 ID 지정 (선택)'],
  assignmentClear: ['Clear course files', '교재 파일 비우기'],
  assignmentRun: ['Compare across assignments', '여러 과제 비교'],
  assignmentDownload: ['Download assignment results', '과제 비교 결과 다운로드'],
  assignmentGuide: [
    'Add two or more published course files. Use the exact assignment IDs issued to learners.',
    '발행한 교재 파일을 두 개 이상 추가하세요. 학습자에게 발급한 과제 ID를 사용하세요.',
  ],
  'other-publication': ['Other publication', '다른 발행본'],
  grading: ['Grading fingerprint', '채점 지문'],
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
  multi: {
    calculate: (
      assignments: readonly CourseAssignmentInput[],
      learners: readonly CourseResultLearner[],
    ) => void;
    download: (report: CourseAssignmentReport) => void;
    saveJson(name: string, value: unknown): void;
    batch(
      selections: Supplement[],
      source: Blob | undefined,
      done: import('./course-followup.js').BatchDone,
    ): void;
    supplement(selection: Supplement, source?: Blob): void;
  },
) {
  panel.innerHTML =
    '<summary data-results="title"></summary><fieldset id="course-results-roster"></fieldset>' +
    '<div class="course-actions"><label class="course-field"><span data-results="learner"></span>' +
    '<input id="course-results-name"></label><button type="button" class="button" id="course-results-add" data-results="add"></button></div>' +
    '<div class="course-actions"><label class="course-field"><span data-results="select"></span>' +
    '<select id="course-results-learners"></select></label>' +
    '<button type="button" class="button" id="course-results-choose" data-results="files"></button>' +
    '<input type="file" id="course-results-files" accept=".json,application/json" multiple hidden>' +
    '<button type="button" class="button" id="course-results-remove" data-results="remove"></button></div>' +
    '<div class="course-actions"><button type="button" class="button" id="course-results-run" data-results="report"></button>' +
    '<button type="button" class="button" id="course-results-download" data-results="download"></button></div>' +
    '<ol id="course-results-uploads"></ol><p id="course-results-status" role="status"></p><ol id="course-results-submissions"></ol>' +
    '<ul id="course-results-puzzles"></ul><hr><p data-results="assignmentGuide"></p>' +
    '<div class="course-actions"><button type="button" class="button" id="course-results-assignment-choose" data-results="assignmentChoose"></button>' +
    '<input type="file" id="course-results-assignment-files" accept=".banora-course" multiple hidden>' +
    '<button type="button" class="button" id="course-results-assignment-clear" data-results="assignmentClear"></button></div>' +
    '<ol id="course-results-assignment-inputs"></ol>' +
    '<div class="course-actions"><button type="button" class="button" id="course-results-assignment-run" data-results="assignmentRun"></button>' +
    '<button type="button" class="button" id="course-results-assignment-download" data-results="assignmentDownload"></button></div>' +
    '<ol id="course-results-assignment-publications"></ol><ol id="course-results-assignment-submissions"></ol>' +
    '<ul id="course-results-assignment-comparisons"></ul><div class="course-actions" id="course-results-comparison-pages" hidden></div><fieldset id="course-results-class" hidden></fieldset>';
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    panel.querySelector<T>('#course-results-' + id)!;
  const name = find<HTMLInputElement>('name');
  name.maxLength = COURSE_RESULTS_LIMITS.learnerId;
  const learners = find<HTMLSelectElement>('learners');
  const files = find<HTMLInputElement>('files');
  const assignmentFiles = find<HTMLInputElement>('assignment-files');
  const assignmentInputs = find<HTMLOListElement>('assignment-inputs');
  const assignments: { course: File; assignmentId?: string }[] = [];
  const roster = new Map<string, readonly File[]>();
  let report: CourseResultsReport | undefined;
  let assignmentReport: CourseAssignmentReport | undefined;
  const rosterTools = mountRoster(
    find<HTMLFieldSetElement>('roster'),
    roster,
    multi.saveJson,
    invalidate,
    signal,
  );
  let grouped = false;
  const dashboard = mountCourseClass(
    find<HTMLFieldSetElement>('class'),
    (data) => multi.saveJson('course.banora-class.json', data),
    (selection) => {
      if (grouped && !assignments[selection.assignment]) return;
      multi.supplement(selection, grouped ? assignments[selection.assignment]!.course : undefined);
    },
    (selections, done) =>
      multi.batch(
        selections,
        grouped ? assignments[selections[0]!.assignment]!.course : undefined,
        done,
      ),
    multi.saveJson,
  );
  let notice: Label | undefined;
  let available = false;
  let busy = false;
  const event = { signal };
  const on = (id: string, fn: () => void) => find(id).addEventListener('click', fn, event);
  const rosterInput = () => Array.from(roster, ([id, submissions]) => ({ id, submissions }));
  function list(id: string, rows: readonly string[]) {
    find(id).replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement('li');
        item.textContent = row;
        return item;
      }),
    );
  }
  function renderAssignments() {
    assignmentInputs.replaceChildren(
      ...assignments.map((entry) => {
        const item = document.createElement('li');
        const label = document.createElement('label');
        const text = document.createElement('span');
        text.dataset.results = 'assignmentId';
        const override = document.createElement('input');
        override.maxLength = 36;
        override.autocomplete = 'off';
        override.spellcheck = false;
        override.value = entry.assignmentId ?? '';
        override.addEventListener('input', () => {
          entry.assignmentId = override.value.trim() || undefined;
          override.setAttribute(
            'aria-invalid',
            String(!!entry.assignmentId && !isCourseLineage(entry.assignmentId)),
          );
          if (grouped) dashboard.show();
          assignmentReport = undefined;
          render();
        });
        label.append(entry.course.name + ' · ', text, ' ', override);
        item.append(label);
        return item;
      }),
    );
  }
  let comparisonPage = 0;
  let lastReport: CourseAssignmentReport | undefined;
  function showAssignmentRows(id: string) {
    if (assignmentReport !== lastReport) {
      comparisonPage = 0;
      lastReport = assignmentReport;
    }
    const pages = find('comparison-pages');
    const count = assignmentReport?.comparisons.length ?? 0;
    pages.hidden = count <= 20;
    if (count > 20) {
      const button = (value: string, offset: number, disabled: boolean) => {
        const el = document.createElement('button');
        el.className = 'button';
        el.type = 'button';
        el.textContent = value;
        el.disabled = disabled;
        el.onclick = () => {
          comparisonPage += offset;
          showAssignmentRows(id);
        };
        return el;
      };
      pages.replaceChildren(
        button('←', -1, !comparisonPage),
        comparisonPage + 1 + ' / ' + Math.ceil(count / 20),
        button('→', 1, (comparisonPage + 1) * 20 >= count),
      );
    }
    const publications = assignmentReport?.assignments ?? [];
    const learner = assignmentReport?.learners.find((row) => row.id === id);
    list(
      'assignment-publications',
      publications.map(
        ({ title, publication }, index) =>
          `#${index + 1} · ${title} · ${publication.assignmentId} · ${publication.editionId}`,
      ),
    );
    list(
      'assignment-submissions',
      learner?.submissions.map((row) =>
        row.status === 'accepted'
          ? `${translate('accepted')} · #${row.assignment + 1}`
          : translate(row.status),
      ) ?? [],
    );
    const cells = learner?.results.map((rows) => new Map(rows.map((row) => [row.puzzle, row])));
    list(
      'assignment-comparisons',
      cells
        ? assignmentReport!.comparisons
            .slice(comparisonPage * 20, (comparisonPage + 1) * 20)
            .map(({ grading }) =>
              grading
                .map(({ fingerprint, entries }) => {
                  const scores = entries.map(({ assignment, puzzle }) => {
                    const cell = cells[assignment]?.get(puzzle);
                    const { chapterTitle, title } = publications[assignment]!.puzzles[puzzle]!;
                    const score = cell
                      ? `${translate('correct')} ${cell.correct}, ${translate('incorrect')} ${cell.incorrect}, ${translate('hints')} ${cell.hints}`
                      : translate('unattempted');
                    return `#${assignment + 1} ${chapterTitle} / ${title} · ${score}`;
                  });
                  return `${translate('grading')} ${fingerprint} · ${scores.join(' | ')}`;
                })
                .join('\n'),
            )
        : [],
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
    const current = roster.get(active) ?? [];
    find('uploads').replaceChildren(
      ...current.map((file, index) => {
        const item = document.createElement('li');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'button';
        remove.textContent = translate('removeFile');
        remove.disabled = busy;
        remove.addEventListener('click', () => {
          if (busy || roster.get(active) !== current) return;
          roster.set(
            active,
            current.filter((_, i) => i !== index),
          );
          invalidate();
        });
        item.append(file.name, ' ', remove);
        return item;
      }),
    );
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
    rosterTools.update(busy);
    void rosterTools.markDuplicates(current, Array.from(find('uploads').querySelectorAll('li')));
    dashboard.update(busy);
    showAssignmentRows(active);
    const canGroup = available || !!assignments.length;
    name.disabled = busy || !canGroup;
    learners.disabled = busy || !canGroup || !roster.size;
    for (const input of assignmentInputs.querySelectorAll('input')) input.disabled = busy;
    for (const [id, disabled] of [
      ['add', !canGroup],
      ['choose', !active || !canGroup],
      ['remove', !active || !canGroup],
      ['run', !roster.size || !available],
      ['download', !report],
      ['assignment-choose', assignments.length >= COURSE_ASSIGNMENT_LIMITS.assignments],
      ['assignment-clear', !assignments.length],
      [
        'assignment-run',
        assignments.length < 2 ||
          !roster.size ||
          assignments.some(({ assignmentId }) => assignmentId && !isCourseLineage(assignmentId)),
      ],
      ['assignment-download', !assignmentReport],
    ] as const)
      find<HTMLButtonElement>(id).disabled = busy || disabled;
  }
  function invalidate() {
    rosterTools.cancel();
    dashboard.show();
    report = undefined;
    assignmentReport = undefined;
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
      if (busy || (!available && !assignments.length) || !existing || !picked.length) return;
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
    rosterTools.forget(learners.value);
    roster.delete(learners.value);
    invalidate();
  });
  on('run', () => calculate(rosterInput()));
  on('download', () => {
    if (report) download(report);
  });
  on('assignment-choose', () => assignmentFiles.click());
  assignmentFiles.addEventListener(
    'change',
    () => {
      const picked = Array.from(assignmentFiles.files ?? []);
      assignmentFiles.value = '';
      if (busy || !picked.length) return;
      const bytes = [...assignments.map(({ course }) => course), ...picked].reduce(
        (sum, course) => sum + course.size,
        0,
      );
      if (
        assignments.length + picked.length > COURSE_ASSIGNMENT_LIMITS.assignments ||
        bytes > COURSE_ASSIGNMENT_LIMITS.courseBytes
      ) {
        notice = 'limit';
        render();
        return;
      }
      assignments.push(...picked.map((course) => ({ course })));
      renderAssignments();
      invalidate();
    },
    event,
  );
  on('assignment-clear', () => {
    assignments.length = 0;
    renderAssignments();
    invalidate();
  });
  on('assignment-run', () => multi.calculate(assignments, rosterInput()));
  on('assignment-download', () => {
    if (assignmentReport) multi.download(assignmentReport);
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
      grouped = false;
      dashboard.show(value);
      report = value;
      notice = undefined;
      render();
    },
    showAssignments(value: CourseAssignmentReport) {
      grouped = true;
      dashboard.show(value);
      assignmentReport = value;
      notice = undefined;
      render();
    },
    reset() {
      rosterTools.reset();
      roster.clear();
      name.value = '';
      files.value = '';
      assignmentFiles.value = '';
      assignments.length = 0;
      renderAssignments();
      panel.open = false;
      invalidate();
    },
  };
}
