import { courseGrowth, recommendSupplements, COURSE_LIMITS } from '@0disoft/banora/course';
import type { CourseClassReport, GrowthStatus, Weakness } from '@0disoft/banora/course';
import type { BatchResult } from './course-jobs.js';
import type { Supplement } from './course-class.js';
import { getUiLocale } from '../ui-language.js';

export type BatchDone = (results: BatchResult[], save: (name: string, blob: Blob) => void) => void;
const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
const state = (key: GrowthStatus) =>
  ({
    baseline: t('Baseline', '첫 시도'),
    improved: t('Improved', '개선'),
    maintained: t('Maintained', '유지'),
    relapsed: t('Relapsed', '재발'),
    stalled: t('Stalled', '정체'),
    changed: t('Grading changed', '채점 변경'),
    unattempted: t('Unattempted', '미응시'),
  })[key];
const reason = (key: Weakness) =>
  ({
    errors: t('Errors', '오답'),
    hints: t('Hints', '힌트'),
    unattempted: t('Unattempted', '미응시'),
    unsolved: t('Unsolved', '미해결'),
  })[key];

export function mountFollowup(
  host: HTMLElement,
  data: CourseClassReport,
  assignment: HTMLSelectElement,
  batch: (selections: Supplement[], done: BatchDone) => void,
  saveJson: (name: string, value: unknown) => void,
) {
  if (!data.learners.length) return;
  const panel = document.createElement('section');
  panel.id = 'course-followup';
  host.append(panel);
  panel.innerHTML = `<details id="growth"><summary>${t('Growth across assignments', '과제별 성장')}</summary>
 <p>${t('Upload assignments oldest first. A solution means at least one correct answer. Only identical grading is compared. Counts are correct / incorrect / hints. Optional event counts cover retained attempts only.', '과제를 오래된 순서대로 올리세요. 정답이 한 번 이상이면 해결로 보고 채점 기준이 같을 때만 비교합니다. 누적 횟수는 정답 / 오답 / 힌트 순입니다. 선택 이력은 보관된 풀이만 집계합니다.')}</p>
 <div class="course-actions"><label>${t('Learner', '학습자')} <select id="growth-learner"></select></label>
 <label>${t('Event summaries for this learner', '이 학습자의 이력 집계 파일')} <input type="file" multiple id="growth-events" accept=".json"></label>
 <button class="button" type="button" id="growth-clear">${t('Clear summaries', '이력 집계 비우기')}</button>
 <button class="button" type="button" id="growth-download">${t('Download growth', '성장 기록 다운로드')}</button></div>
 <p id="growth-status" role="status"></p><ol id="growth-rows"></ol>
 <div class="course-actions"><button class="button" type="button" id="growth-prev">${t('Previous', '이전')}</button>
 <span id="growth-page"></span><button class="button" type="button" id="growth-next">${t('Next', '다음')}</button></div></details>
 <details id="supplements"><summary>${t('Personal and group supplements', '개인·그룹 보충 교재')}</summary>
 <p>${t('Uses the assignment selected above. Clean solves are excluded. Groups require two or more learners sharing a weak puzzle. Missing attempts may mean no submission. Review each selection before approval.', '위에서 선택한 과제를 기준으로 합니다. 오답·힌트 없이 해결한 문제는 제외합니다. 공통 약점이 있는 두 명 이상을 그룹으로 묶습니다. 미응시에는 미제출도 포함되므로 승인 전에 확인하세요.')}</p>
 <div class="course-actions"><select aria-label="${t('Audience', '대상')}" id="supplement-mode"><option value="individual">${t('Individual', '개인')}</option><option value="group">${t('Group', '그룹')}</option></select>
 <select id="supplement-target" aria-label="${t('Recipients', '학습자')}"></select></div>
 <p id="supplement-excluded"></p>
 <div id="supplement-puzzles"></div>
 <div class="course-actions"><button class="button" type="button" id="supplement-queue">${t('Queue selection', '목록에 담기')}</button>
 <button class="button" type="button" id="supplement-publish">${t('Approve and publish queued assignments', '목록 승인 후 일괄 발행')}</button></div>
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
        state(row.status),
        t('Cumulative ', '누적 ') + [c.correct, c.incorrect, c.hints].join(' / '),
        e
          ? t('Independent / attempts ', '독립 해결 / 시도 ') +
            e.independent +
            ' / ' +
            (e.correct + e.incorrect) +
            t(' · hints ', ' · 힌트 ') +
            e.hints
          : t('Events not measured', '이력 미측정'),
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
      el('growth-status').textContent = t('Summaries loaded for ', '이력 집계 적용 · ') + id;
    } catch {
      if (token === request)
        el('growth-status').textContent = t(
          'Rejected. Check publication, duplicates and counts.',
          '과제, 중복 파일, 제출 횟수를 확인하세요. 적용하지 않았습니다.',
        );
    }
  };
  draw();
  const mode = el<HTMLSelectElement>('supplement-mode'),
    target = el<HTMLSelectElement>('supplement-target');
  const selection = el('supplement-puzzles'),
    pending = el('supplement-pending'),
    output = el('supplement-output');
  let plans: ReturnType<typeof recommendSupplements> = [];
  const queue = new Map<number, { draft: Supplement; recipients: string[] }>();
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
      remove.textContent = t('Remove', '제외');
      remove.onclick = () => {
        queue.delete(id);
        showQueue();
      };
      li.append(
        entry.recipients.join(', ') +
          ' · ' +
          entry.draft.puzzles.map((p) => p.chapter + '/' + p.puzzle).join(', ') +
          ' ',
        remove,
      );
      pending.append(li);
    }
    validate();
  }
  function draft() {
    selection.replaceChildren();
    const plan = plans[target.selectedIndex],
      source = data.assignments[assignment.selectedIndex]!;
    el('supplement-excluded').textContent = plan
      ? t(
          'Excluded (solved cleanly or outside this group) ',
          '제외 (오답·힌트 없이 해결 또는 그룹 외) ',
        ) +
        (source.puzzles.length - plan.puzzles.length)
      : t('No eligible recipients', '추천 대상 없음');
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
          row.reasons.map(reason).join(', '),
      );
      selection.append(label);
    }
    validate();
  }
  function reset() {
    queue.clear();
    showQueue();
    plans = recommendSupplements(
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
  assignment.addEventListener('change', reset);
  el('supplement-queue').onclick = () => {
    const source = data.assignments[assignment.selectedIndex]!,
      plan = plans[target.selectedIndex];
    if (!plan) return;
    const puzzles = Array.from(
      selection.querySelectorAll<HTMLInputElement>('input:checked'),
      (box) => {
        const { chapter, puzzle, fingerprint } = source.puzzles[Number(box.value)]!;
        return { chapter, puzzle, fingerprint };
      },
    );
    if (!puzzles.length) return;
    const title = (t('Practice · ', '보충 · ') + source.title).slice(0, COURSE_LIMITS.title);
    queue.set(target.selectedIndex, {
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
            row.append(t('Failed', '실패') + ' · ' + result.reason);
            return { ...base, status: 'failed', reason: result.reason };
          }
          const filename = 'practice-' + result.record.publication.assignmentId + '.html';
          const button = document.createElement('button');
          button.className = 'button';
          button.type = 'button';
          button.textContent = t('Download lesson ', '교재 다운로드 ') + (i + 1);
          button.onclick = () => save(filename, result.html);
          row.append(button);
          return { ...base, status: 'ready', filename, publication: result.record.publication };
        });
        const receipt = document.createElement('button');
        receipt.type = 'button';
        receipt.className = 'button';
        receipt.id = 'supplement-manifest';
        receipt.textContent = t('Download teacher mapping', '교사용 발행 목록 다운로드');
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
