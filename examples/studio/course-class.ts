import { summarizeCourseClass, COURSE_LIMITS } from '@0disoft/banora/course';
import type {
  CourseClassReport,
  CourseResultsReport,
  CourseAssignmentReport,
} from '@0disoft/banora/course';
import { mountFollowup } from './course-followup.js';
import type { BatchDone } from './course-followup.js';
import { getUiLocale } from '../ui-language.js';

type Assignment = CourseClassReport['assignments'][number];
export type Supplement = {
  assignment: number;
  publication: Assignment['publication'];
  title: string;
  puzzles: readonly { chapter: string; puzzle: string; fingerprint: string }[];
};
const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
const rate = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat(getUiLocale(), { style: 'percent', maximumFractionDigits: 1 }).format(
        n,
      );

export function mountCourseClass(
  host: HTMLFieldSetElement,
  download: (summary: CourseClassReport) => void,
  publish: (draft: Supplement) => void,
  batch: (selections: Supplement[], done: BatchDone) => void,
  saveJson: (name: string, value: unknown) => void,
) {
  let summary: CourseClassReport | undefined;
  let locale = getUiLocale();
  function show(report?: CourseResultsReport | CourseAssignmentReport) {
    summary = report && summarizeCourseClass(report);
    render();
  }
  function render() {
    host.hidden = !summary;
    host.replaceChildren();
    if (!summary) return;
    const data = summary;
    locale = getUiLocale();
    host.innerHTML = `<legend>${t('Class overview', '학급 분석')}</legend>
 <div class="course-actions">
 <label>${t('Assignment', '과제')} <select id="course-class-assignment"></select></label>
 <label>${t('Filter', '필터')} <select id="course-class-filter">
 <option value="all">${t('All puzzles', '모든 문제')}</option>
 <option value="incorrect">${t('With errors', '오답 있음')}</option>
 <option value="hints">${t('With hints', '힌트 사용')}</option>
 <option value="unattempted">${t('With missing attempts', '미시도자 있음')}</option></select></label>
 <label>${t('Sort', '정렬')} <select id="course-class-sort">
 <option value="order">${t('Lesson order', '교재 순서')}</option>
 <option value="correctRate">${t('Lowest correct rate', '정답 비율 낮은 순')}</option>
 <option value="incorrect">${t('Most errors', '오답 많은 순')}</option>
 <option value="hints">${t('Most hints', '힌트 많은 순')}</option>
 <option value="unattempted">${t('Most unattempted', '미시도자 많은 순')}</option></select></label>
 </div>
 <p>${t('Cells show correct / incorrect / hints. Attempts exclude hints alone. Rates use all learners and all graded answers respectively.', '각 칸은 정답 / 오답 / 힌트 횟수입니다. 힌트만 본 경우는 미시도로 집계합니다. 시도율은 명단 전체, 정답 비율은 정답과 오답 횟수의 합이 기준입니다.')}</p>
 <div class="course-actions" id="course-class-columns" hidden><button class="button" type="button" id="course-class-left">←</button><span id="course-class-window"></span><button class="button" type="button" id="course-class-right">→</button></div>
 <div class="course-matrix" tabindex="0"><table id="course-class-table"></table></div>
 <div class="course-actions"><button type="button" class="button" id="course-class-prev">${t('Previous', '이전')}</button><span id="course-class-count" role="status"></span><button type="button" class="button" id="course-class-next">${t('Next', '다음')}</button></div>
 <div class="course-actions"><button type="button" class="button" id="course-class-download">${t('Download class statistics', '학급 통계 다운로드')}</button>
 <button type="button" class="button" id="course-class-review">${t('Review filtered puzzles for a new assignment', '필터 결과로 보충 교재 검토')}</button></div>
 <div id="course-class-draft" hidden>
 <label class="course-field">${t('Supplement title', '보충 교재 제목')} <input id="course-class-title"></label>
 <p>${t('Check the puzzles to include. Publishing downloads a separate offline lesson with a new assignment ID.', '포함할 문제를 확인하세요. 새 과제 ID로 별도의 오프라인 수업을 내려받습니다.')}</p>
 <div id="course-class-selection"></div>
 <button type="button" class="button primary" id="course-class-publish">${t('Approve and publish supplement', '승인 후 보충 교재 발행')}</button>
 </div>`;
    const el = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
      host.querySelector<T>('#course-class-' + id)!;
    const assignment = el<HTMLSelectElement>('assignment'),
      filter = el<HTMLSelectElement>('filter'),
      sort = el<HTMLSelectElement>('sort');
    for (const [i, a] of data.assignments.entries())
      assignment.add(
        new Option(
          '#' +
            (i + 1) +
            ' · ' +
            a.title +
            ' · ' +
            (a.publication?.assignmentId ?? t('Practice', '연습')),
          String(i),
        ),
      );
    const title = el<HTMLInputElement>('title');
    title.maxLength = COURSE_LIMITS.title;
    const table = el<HTMLTableElement>('table');
    const current = () => data.assignments[assignment.selectedIndex]!;
    let page = 0,
      column = 0;
    const size = 20;
    function filtered() {
      const key = filter.value as 'all' | 'incorrect' | 'hints' | 'unattempted';
      const order = sort.value as 'order' | 'correctRate' | 'incorrect' | 'hints' | 'unattempted';
      const rows = current().puzzles.filter((p) => key === 'all' || p[key] > 0);
      if (order !== 'order')
        rows.sort((a, b) =>
          order === 'correctRate'
            ? (a.correctRate ?? 2) - (b.correctRate ?? 2)
            : b[order] - a[order],
        );
      return rows;
    }
    function draw() {
      const rows = filtered();
      el('columns').hidden = data.learners.length <= 8;
      el('window').textContent =
        t('Learners ', '학습자 ') +
        (column + 1) +
        '–' +
        Math.min(data.learners.length, column + 8) +
        ' / ' +
        data.learners.length;
      el('left').disabled = !column;
      el('right').disabled = column + 8 >= data.learners.length;
      table.replaceChildren();
      const head = table.createTHead().insertRow();
      for (const label of [
        t('Puzzle', '문제'),
        t('Attempt rate', '시도율'),
        t('Correct rate', '정답 비율'),
        t('Errors', '오답'),
        t('Hints', '힌트'),
        t('Unattempted', '미시도자'),
        ...data.learners.slice(column, column + 8),
      ]) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = label;
        head.append(th);
      }
      const body = table.createTBody();
      for (const puzzle of rows.slice(page * size, (page + 1) * size)) {
        const tr = body.insertRow(),
          th = document.createElement('th');
        th.scope = 'row';
        th.textContent =
          puzzle.chapterTitle + ' / ' + puzzle.title + ' · ' + puzzle.fingerprint.slice(0, 8);
        th.title = puzzle.fingerprint;
        tr.append(th);
        for (const value of [
          rate(puzzle.attemptRate),
          rate(puzzle.correctRate),
          puzzle.incorrect,
          puzzle.hints,
          puzzle.unattempted,
          ...puzzle.cells
            .slice(column, column + 8)
            .map((c) => [c.correct, c.incorrect, c.hints].join(' / ')),
        ])
          tr.insertCell().textContent = String(value);
      }
      el('count').textContent =
        (rows.length ? page * size + 1 : 0) +
        '–' +
        Math.min(rows.length, (page + 1) * size) +
        ' / ' +
        rows.length;
      el('prev').disabled = !page;
      el('next').disabled = (page + 1) * size >= rows.length;
      el('review').disabled = !rows.length;
    }
    for (const control of [assignment, filter, sort])
      control.onchange = () => {
        page = 0;
        el('draft').hidden = true;
        draw();
      };
    el('left').onclick = () => {
      column -= 8;
      draw();
    };
    el('right').onclick = () => {
      column += 8;
      draw();
    };
    el('prev').onclick = () => {
      page--;
      draw();
    };
    el('next').onclick = () => {
      page++;
      draw();
    };
    el('download').onclick = () => download(data);
    const selection = el<HTMLElement>('selection');
    const validate = () => {
      el('publish').disabled = !title.value.trim() || !selection.querySelector('input:checked');
    };
    title.oninput = selection.onchange = validate;
    el('review').onclick = () => {
      const chosen = new Set(filtered());
      title.value = (t('Practice · ', '보충 · ') + current().title).slice(0, title.maxLength);
      selection.replaceChildren();
      for (const [index, puzzle] of current().puzzles.entries()) {
        if (!chosen.has(puzzle)) continue;
        const label = document.createElement('label'),
          box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = true;
        box.value = String(index);
        label.append(
          box,
          ' ' +
            puzzle.chapterTitle +
            ' / ' +
            puzzle.title +
            ' · ' +
            puzzle.puzzle +
            ' · ' +
            puzzle.fingerprint.slice(0, 8),
        );
        selection.append(label);
      }
      el('draft').hidden = false;
      validate();
      title.focus();
    };
    el('publish').onclick = () => {
      if (el('draft').hidden || !title.value.trim()) return;
      const puzzles = Array.from(
        selection.querySelectorAll<HTMLInputElement>('input:checked'),
        (box) => {
          const { chapter, puzzle, fingerprint } = current().puzzles[Number(box.value)]!;
          return { chapter, puzzle, fingerprint };
        },
      );
      if (puzzles.length)
        publish({
          title: title.value.trim(),
          assignment: assignment.selectedIndex,
          publication: current().publication,
          puzzles,
        });
    };
    mountFollowup(host, data, assignment, batch, saveJson);
    draw();
  }
  return {
    show,
    update(busy: boolean) {
      host.disabled = busy;
      if (locale !== getUiLocale()) render();
    },
  };
}
