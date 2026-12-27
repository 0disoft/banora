import { summarizeCourseClass, COURSE_LIMITS } from '@0disoft/banora/course';
import type {
  CourseClassReport,
  CourseResultsReport,
  CourseAssignmentReport,
} from '@0disoft/banora/course';
import { mountFollowup } from './course-followup.js';
import type { BatchDone } from './course-followup.js';
import { featureText, getUiLocale } from '../ui-language.js';

type Assignment = CourseClassReport['assignments'][number];
export type Supplement = {
  assignment: number;
  publication: Assignment['publication'];
  title: string;
  puzzles: readonly { chapter: string; puzzle: string; fingerprint: string }[];
};
const t = featureText('classroom');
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
  let assignments: CourseAssignmentReport | undefined;
  let summary: CourseClassReport | undefined;
  let locale = getUiLocale();
  function show(report?: CourseResultsReport | CourseAssignmentReport) {
    assignments = report?.schemaVersion === 'banora.assignment-results/v1' ? report : undefined;
    summary = report && summarizeCourseClass(report);
    render();
  }
  function render() {
    host.hidden = !summary;
    host.replaceChildren();
    if (!summary) return;
    const data = summary;
    locale = getUiLocale();
    host.innerHTML = `<legend>${t('overview')}</legend>
 <div class="course-actions">
 <label>${t('assignment')} <select id="course-class-assignment"></select></label>
 <label>${t('filter')} <select id="course-class-filter">
 <option value="all">${t('all')}</option>
 <option value="incorrect">${t('errorsFilter')}</option>
 <option value="hints">${t('hintsFilter')}</option>
 <option value="unattempted">${t('missingFilter')}</option></select></label>
 <label>${t('sort')} <select id="course-class-sort">
 <option value="order">${t('order')}</option>
 <option value="correctRate">${t('lowestRate')}</option>
 <option value="incorrect">${t('mostErrors')}</option>
 <option value="hints">${t('mostHints')}</option>
 <option value="unattempted">${t('mostMissing')}</option></select></label>
 </div>
 <p>${t('help')}</p>
 <div class="course-actions" id="course-class-columns" hidden><button class="button" type="button" id="course-class-left">←</button><span id="course-class-window"></span><button class="button" type="button" id="course-class-right">→</button></div>
 <div class="course-matrix" tabindex="0"><table id="course-class-table"></table></div>
 <div class="course-actions"><button type="button" class="button" id="course-class-prev">${t('previous')}</button><span id="course-class-count" role="status"></span><button type="button" class="button" id="course-class-next">${t('next')}</button></div>
 <div class="course-actions"><button type="button" class="button" id="course-class-download">${t('download')}</button>
 <button type="button" class="button" id="course-class-review">${t('review')}</button></div>
 <div id="course-class-draft" hidden>
 <label class="course-field">${t('title')} <input id="course-class-title"></label>
 <p>${t('instructions')}</p>
 <div id="course-class-selection"></div>
 <button type="button" class="button primary" id="course-class-publish">${t('publish')}</button>
 </div>`;
    const el = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
      host.querySelector<T>('#course-class-' + id)!;
    const assignment = el<HTMLSelectElement>('assignment'),
      filter = el<HTMLSelectElement>('filter'),
      sort = el<HTMLSelectElement>('sort');
    for (const [i, a] of data.assignments.entries())
      assignment.add(
        new Option(
          '#' + (i + 1) + ' · ' + a.title + ' · ' + (a.publication?.assignmentId ?? t('practice')),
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
        t('learners') +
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
        t('puzzle'),
        t('attemptRate'),
        t('correctRate'),
        t('errors'),
        t('hints'),
        t('unattempted'),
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
      title.value = (t('practicePrefix') + current().title).slice(0, title.maxLength);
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
    mountFollowup(host, data, assignment, batch, saveJson, assignments);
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
