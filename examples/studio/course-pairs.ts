import {
  compareAssignmentGrowth,
  recommendSupplements,
  type CourseAssignmentReport,
  type CourseClassReport,
} from '@0disoft/banora/course';
import { featureText, getUiLocale } from '../ui-language.js';

const t = featureText('followup');
export type PairSelection = Map<number, Set<string>>;

export function pairedPlans(
  data: CourseClassReport,
  after: number,
  selection: PairSelection,
  group: boolean,
) {
  const plans = recommendSupplements(data, after, 'individual');
  const groups = new Map<string, (typeof plans)[number]>();
  for (const plan of plans) {
    const id = plan.learners[0]!;
    const puzzles = plan.puzzles.filter((p) => selection.get(p.index)?.has(id));
    if (!puzzles.length) continue;
    const key = group ? JSON.stringify(puzzles.map((p) => p.index)) : id;
    const existing = groups.get(key);
    if (!existing) groups.set(key, { learners: [id], puzzles });
    else {
      existing.learners.push(id);
      puzzles.forEach((p, i) => {
        const row = existing.puzzles[i]!;
        row.reasons = [...new Set([...row.reasons, ...p.reasons])];
      });
    }
  }
  return [...groups.values()];
}

export function mountPairs(
  panel: HTMLElement,
  report: CourseAssignmentReport,
  after: HTMLSelectElement,
  select: (pairs: PairSelection | undefined) => void,
) {
  const host = document.createElement('section');
  host.id = 'assignment-pairs';
  host.innerHTML = `<div class="course-actions"><label>${t('priorAssignment')} <select id="pair-before"></select></label>
 <span id="pair-after"></span></div><p>${t('pairHelp')}</p>
 <ol id="pair-rows"></ol><button class="button" type="button" id="pair-clear">${t('manualSuggestions')}</button>`;
  panel.prepend(host);
  const before = host.querySelector('select')!,
    list = host.querySelector('ol')!,
    clear = host.querySelector('button')!;
  const format = new Intl.NumberFormat(getUiLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  function draw() {
    list.replaceChildren();
    clear.hidden = !before.value;
    const target = report.assignments[after.selectedIndex]!;
    host.querySelector('span')!.textContent = '→ ' + after.selectedOptions[0]!.text;
    list.onchange = null;
    if (!before.value) return;
    const rows = compareAssignmentGrowth(report, Number(before.value), after.selectedIndex);
    const choices = new Map<HTMLInputElement, { index: number; labels: readonly string[] }>();
    for (const row of rows) {
      const puzzle = target.puzzles[row.puzzle]!;
      const li = document.createElement('li'),
        title = document.createElement('strong');
      title.textContent = puzzle.chapterTitle + ' / ' + puzzle.title;
      const reference = document.createElement('small');
      reference.textContent = puzzle.puzzle + ' · ' + puzzle.fingerprint.slice(0, 8);
      li.append(title, ' ', reference);
      if (row.status !== 'comparable') li.append(' · ' + t(row.status));
      const stats = document.createElement('div');
      stats.className = 'pair-stats';
      if (row.status === 'comparable') {
        for (const key of ['improved', 'maintained', 'relapsed', 'stalled'] as const) {
          const labels = row.labels[key];
          const label = document.createElement('label');
          if ((key === 'relapsed' || key === 'stalled') && labels.length) {
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.dataset.status = key;
            choices.set(box, { index: row.puzzle, labels });
            label.append(box, ' ');
          }
          label.dataset.outcome = key;
          const value = document.createElement('strong');
          value.textContent =
            labels.length +
            (row.paired ? ' / ' + row.paired : '') +
            (key === 'improved' && row.improvementRate !== null
              ? ' (' + format.format(row.improvementRate) + ')'
              : '');
          label.append(t(key) + ' ', value);
          if (row.paired)
            label.style.setProperty('--share', (100 * labels.length) / row.paired + '%');
          stats.append(label);
        }
      }
      const excluded = document.createElement('p');
      for (const key of ['unattempted', 'missing', 'changed', 'unidentified'] as const) {
        const count = document.createElement('span');
        count.textContent = t(key) + ' ' + row.excluded[key];
        if (row.excluded[key]) count.className = 'pair-exclusion';
        excluded.append(count);
      }
      li.append(stats, excluded);
      list.append(li);
    }
    list.onchange = () => {
      const chosen: PairSelection = new Map();
      for (const [box, { index, labels }] of choices)
        if (box.checked) chosen.set(index, new Set([...(chosen.get(index) ?? []), ...labels]));
      clear.hidden = false;
      select(chosen);
    };
  }
  function reset() {
    const prior = before.value;
    before.replaceChildren(new Option('—', ''));
    for (const option of after.options)
      if (option.index !== after.selectedIndex) before.add(new Option(option.text, option.value));
    if (prior && prior !== after.value) before.value = prior;
    draw();
  }
  clear.onclick = () => {
    before.value = '';
    draw();
    select(undefined);
  };
  before.onchange = () => {
    draw();
    select(before.value ? new Map() : undefined);
  };
  after.addEventListener('change', () => {
    const paired = !clear.hidden;
    reset();
    if (paired) clear.hidden = false;
    select(paired ? new Map() : undefined);
  });
  reset();
}
