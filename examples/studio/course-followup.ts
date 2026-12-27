import { mountPairs, pairedPlans, type PairSelection } from './course-pairs.js';
import { courseGrowth, recommendSupplements, COURSE_LIMITS } from '@0disoft/banora/course';
import type { CourseClassReport, CourseAssignmentReport } from '@0disoft/banora/course';
import type { BatchResult } from './course-jobs.js';
import type { Supplement } from './course-class.js';
import { featureText } from '../ui-language.js';

export type BatchDone = (results: BatchResult[], save: (name: string, blob: Blob) => void) => void;
const t = featureText('followup');
export function mountFollowup(
  host: HTMLElement,
  data: CourseClassReport,
  assignment: HTMLSelectElement,
  batch: (selections: Supplement[], done: BatchDone) => void,
  saveJson: (name: string, value: unknown) => void,
  report?: CourseAssignmentReport,
) {
  if (!data.learners.length) return;
  const panel = document.createElement('section');
  panel.id = 'course-followup';
  host.append(panel);
  panel.innerHTML = `<details id="growth"><summary>${t('growth')}</summary>
 <p>${t('order')}</p>
 <div class="course-actions"><label>${t('learner')} <select id="growth-learner"></select></label>
 <label>${t('summaries')} <input type="file" multiple id="growth-events" accept=".json"></label>
 <button class="button" type="button" id="growth-clear">${t('clear')}</button>
 <button class="button" type="button" id="growth-download">${t('download')}</button></div>
 <p id="growth-status" role="status"></p><ol id="growth-rows"></ol>
 <div class="course-actions"><button class="button" type="button" id="growth-prev">${t('previous')}</button>
 <span id="growth-page"></span><button class="button" type="button" id="growth-next">${t('next')}</button></div></details>
 <details id="supplements"><summary>${t('supplements')}</summary>
 <p>${t('help')}</p>
 <div class="course-actions"><select aria-label="${t('audience')}" id="supplement-mode"><option value="individual">${t('individual')}</option><option value="group">${t('group')}</option></select>
 <select id="supplement-target" aria-label="${t('recipients')}"></select></div>
 <p id="supplement-excluded"></p>
 <div id="supplement-puzzles"></div>
 <div class="course-actions"><button class="button" type="button" id="supplement-queue">${t('queue')}</button>
 <button class="button" type="button" id="supplement-publish">${t('publish')}</button></div>
 <ol id="supplement-pending"></ol></details>
 <div id="supplement-output" role="status"></div>`;
  const el = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
    panel.querySelector<T>('#' + id)!;
  const learner = el<HTMLSelectElement>('growth-learner');
  for (const id of data.learners) learner.add(new Option(id, id));
  const summaries = new Map<string, string[]>();
  let page = 0,
    token = 0;
  const current = () => courseGrowth(data, learner.value, summaries.get(learner.value));
  function draw() {
    const report = current(),
      list = el('growth-rows');
    list.replaceChildren();
    for (const row of report.rows.slice(page * 20, page * 20 + 20)) {
      const puzzle = data.assignments[row.assignment]!.puzzles[row.puzzle]!;
      const item = document.createElement('li');
      const c = row.cumulative,
        e = row.observed;
      item.textContent = [
        '#' + (row.assignment + 1),
        puzzle.chapterTitle + ' / ' + puzzle.title,
        puzzle.fingerprint.slice(0, 8),
        t(row.status),
        t('cumulative') + [c.correct, c.incorrect, c.hints].join(' / '),
        e
          ? t('independent') +
            e.independent +
            ' / ' +
            (e.correct + e.incorrect) +
            t('hintCount') +
            e.hints
          : t('notMeasured'),
      ].join(' · ');
      list.append(item);
    }
    el('growth-page').textContent =
      page + 1 + ' / ' + Math.max(1, Math.ceil(report.rows.length / 20));
    el('growth-prev').disabled = !page;
    el('growth-next').disabled = (page + 1) * 20 >= report.rows.length;
  }
  el('growth-prev').onclick = () => {
    page--;
    draw();
  };
  el('growth-next').onclick = () => {
    page++;
    draw();
  };
  learner.onchange = () => {
    token++;
    page = 0;
    el('growth-status').textContent = '';
    draw();
  };
  el('growth-clear').onclick = () => {
    summaries.delete(learner.value);
    learner.onchange?.(new Event('change'));
  };
  el('growth-download').onclick = () => saveJson('growth.json', current());
  const files = el<HTMLInputElement>('growth-events');
  files.onchange = async () => {
    const chosen = Array.from(files.files ?? []),
      id = learner.value,
      request = ++token;
    files.value = '';
    if (!chosen.length) return;
    try {
      if (chosen.length > data.assignments.length || chosen.some((file) => file.size > 131072))
        throw Error();
      const texts = await Promise.all(chosen.map((f) => f.text()));
      if (token !== request || !panel.isConnected) return;
      courseGrowth(data, id, texts);
      summaries.set(id, texts);
      draw();
      el('growth-status').textContent = t('loaded') + id;
    } catch {
      if (token === request) el('growth-status').textContent = t('rejected');
    }
  };
  draw();
  const mode = el<HTMLSelectElement>('supplement-mode'),
    target = el<HTMLSelectElement>('supplement-target');
  const selection = el('supplement-puzzles'),
    pending = el('supplement-pending'),
    output = el('supplement-output');
  let pairs: PairSelection | undefined;
  let plans: ReturnType<typeof recommendSupplements> = [];
  const queue = new Map<number, { draft: Supplement; recipients: string[]; reasons: string[] }>();
  function validate() {
    el('supplement-queue').disabled =
      !selection.querySelector('input:checked') ||
      (!queue.has(target.selectedIndex) && queue.size >= 8);
    el('supplement-publish').disabled = !queue.size;
  }
  function showQueue() {
    pending.replaceChildren();
    for (const [id, entry] of queue) {
      const li = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button';
      remove.textContent = t('remove');
      remove.onclick = () => {
        queue.delete(id);
        showQueue();
      };
      li.append(
        entry.recipients.join(', ') +
          ' · ' +
          entry.draft.puzzles
            .map((p, i) => p.chapter + '/' + p.puzzle + ' (' + entry.reasons[i] + ')')
            .join(', ') +
          ' ',
        remove,
      );
      pending.append(li);
    }
    if (pairs && queue.size) {
      const count = new Set([...queue.values()].flatMap((entry) => entry.recipients)).size;
      const summary = document.createElement('li');
      summary.textContent =
        t('recipients') +
        ' ' +
        count +
        ' · ' +
        t('excludedLabels') +
        ' ' +
        (data.learners.length - count);
      pending.append(summary);
    }
    validate();
  }
  function draft() {
    selection.replaceChildren();
    const plan = plans[target.selectedIndex],
      source = data.assignments[assignment.selectedIndex]!;
    el('supplement-excluded').textContent = plan
      ? t('excluded') + (source.puzzles.length - plan.puzzles.length)
      : t('noRecipients');
    if (pairs)
      el('supplement-excluded').append(
        ' · ' +
          t('excludedLabels') +
          ' ' +
          (data.learners.length - new Set(plans.flatMap((p) => p.learners)).size),
      );
    for (const row of plan?.puzzles ?? []) {
      const puzzle = source.puzzles[row.index]!;
      const label = document.createElement('label'),
        box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = true;
      box.value = String(row.index);
      label.append(
        box,
        ' ' +
          puzzle.chapterTitle +
          ' / ' +
          puzzle.title +
          ' · ' +
          row.reasons.map((reason) => t(reason)).join(', '),
      );
      selection.append(label);
    }
    validate();
  }
  function reset() {
    queue.clear();
    showQueue();
    plans = pairs
      ? pairedPlans(data, assignment.selectedIndex, pairs, mode.value === 'group')
      : recommendSupplements(
          data,
          assignment.selectedIndex,
          mode.value === 'group' ? 'group' : 'individual',
        );
    target.replaceChildren(...plans.map((p) => new Option(p.learners.join(', '))));
    draft();
  }
  selection.onchange = validate;
  target.onchange = draft;
  mode.onchange = reset;
  if (report && report.assignments.length > 1)
    mountPairs(panel, report, assignment, (chosen) => {
      pairs = chosen;
      reset();
      if (chosen) {
        el<HTMLDetailsElement>('supplements').open = true;
      }
    });
  assignment.addEventListener('change', () => {
    pairs = undefined;
    reset();
  });
  el('supplement-queue').onclick = () => {
    const source = data.assignments[assignment.selectedIndex]!,
      plan = plans[target.selectedIndex];
    if (!plan) return;
    const checked = new Set(
      Array.from(selection.querySelectorAll<HTMLInputElement>('input:checked'), (box) =>
        Number(box.value),
      ),
    );
    const chosen = plan.puzzles.filter((row) => checked.has(row.index));
    if (!chosen.length) return;
    const puzzles = chosen.map((row) => {
      const { chapter, puzzle, fingerprint } = source.puzzles[row.index]!;
      return { chapter, puzzle, fingerprint };
    });
    const reasons = chosen.map((row) => row.reasons.map((reason) => t(reason)).join(', '));
    const title = (t('practicePrefix') + source.title).slice(0, COURSE_LIMITS.title);
    queue.set(target.selectedIndex, {
      reasons,
      recipients: plan.learners,
      draft: {
        assignment: assignment.selectedIndex,
        publication: source.publication,
        puzzles,
        title,
      },
    });
    showQueue();
  };
  el('supplement-publish').onclick = () => {
    if (!queue.size) return;
    const entries = [...queue.values()];
    batch(
      entries.map((e) => e.draft),
      (results, save) => {
        if (!panel.isConnected) return;
        output.replaceChildren();
        const records = results.map((result, i) => {
          const { draft, recipients } = entries[i]!;
          const row = document.createElement('p');
          row.textContent = recipients.join(', ') + ' · ';
          output.append(row);
          const base = { recipients, source: draft.publication ?? null, puzzles: draft.puzzles };
          if (!result.ok) {
            row.append(t('failed') + ' · ' + result.reason);
            return { ...base, status: 'failed', reason: result.reason };
          }
          const filename = 'practice-' + result.record.publication.assignmentId + '.html';
          const button = document.createElement('button');
          button.className = 'button';
          button.type = 'button';
          button.textContent = t('downloadLesson') + (i + 1);
          button.onclick = () => save(filename, result.html);
          row.append(button);
          return { ...base, status: 'ready', filename, publication: result.record.publication };
        });
        const receipt = document.createElement('button');
        receipt.type = 'button';
        receipt.className = 'button';
        receipt.id = 'supplement-manifest';
        receipt.textContent = t('mapping');
        receipt.onclick = () =>
          saveJson('supplements.json', { schemaVersion: 'banora.supplements/v1', records });
        output.append(receipt);
        queue.clear();
        showQueue();
      },
    );
  };
  reset();
}
