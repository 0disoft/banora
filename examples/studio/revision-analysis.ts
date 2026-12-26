import type { AnalysisReview, ReviewReuseDiagnostic } from '@0disoft/banora/analysis';
import { STUDIO_REVIEW_MAX_VISITS } from '../katago-cli/review-limit.js';
import { featureText, translateUi } from '../ui-language.js';

const reasons: Record<ReviewReuseDiagnostic['sources'][number]['status'], string> = {
  matched: 'Matching result',
  missing: 'No source row',
  'not-ready': 'Result not ready',
  'input-mismatch': 'Analysis input changed',
  'invalid-result': 'Result rejected',
};

export function showRevisionAnalysis(
  host: HTMLElement,
  review: AnalysisReview,
  restore: boolean,
  submit: (indices: number[]) => void,
) {
  const rows = review.rows;
  const decisions = review.reuseDiagnostics;
  const pending = new Set(review.plan().positions);
  const overLimit = review.limits.maxVisits > STUDIO_REVIEW_MAX_VISITS;
  const selected = new Set<number>();
  const order = { conflict: 0, pending: 1, gap: 2, reused: 3 };
  const entries = [...decisions].sort((a, b) => order[a.outcome] - order[b.outcome]);
  const list = document.createElement('div');
  list.className = 'reuse-rows';
  const actions = document.createElement('div');
  actions.className = 'draft-actions';
  function button(text: string, click: () => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'button';
    el.textContent = translateUi(text);
    el.addEventListener('click', click);
    return el;
  }
  let page = 0;
  const size = 10;
  const count = Math.ceil(entries.length / size);
  const position = document.createElement('output');
  const back = button('Previous page', () => render(page - 1));
  const forward = button('Next page', () => render(page + 1));
  const plan = button(restore ? 'Restore B and plan reanalysis' : 'Plan reanalysis', () => {
    if (selected.size && host.contains(plan)) submit([...selected].sort((a, b) => a - b));
  });
  plan.id = 'revision-plan';
  const estimate = document.createElement('output');
  function update() {
    plan.disabled = !selected.size;
    estimate.textContent =
      translateUi('Selected positions') + ' ' + selected.size + ' / ' + pending.size;
  }
  function render(next: number) {
    page = next;
    list.replaceChildren();
    position.textContent = page + 1 + ' / ' + count;
    back.disabled = page === 0;
    forward.disabled = page + 1 === count;
    for (const { index, outcome, sources } of entries.slice(page * size, (page + 1) * size)) {
      const row = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = String(index + 1);
      check.disabled = overLimit || !pending.has(index);
      check.checked = selected.has(index);
      check.addEventListener('change', () => {
        if (check.checked) selected.add(index);
        else selected.delete(index);
        update();
      });
      const name = document.createElement('strong');
      name.textContent = '#' + (index + 1) + ' · ' + translateUi('Move ' + rows[index]!.moveNumber);
      const reason = document.createElement('span');
      const details = sources.map(
        (source) => source.revisionId.slice(0, 12) + ' · ' + translateUi(reasons[source.status]),
      );
      if (outcome === 'conflict') details.unshift(translateUi('Conflicting results'));
      if (outcome === 'gap') details.push(translateUi('Position unavailable'));
      reason.textContent = details.join(' / ');
      reason.title = sources.map((s) => s.revisionId).join(' / ');
      row.append(check, name, reason);
      list.append(row);
    }
  }
  if (count > 1) actions.append(back, position, forward);
  if (pending.size && overLimit) {
    estimate.textContent = featureText('review')('budget');
    actions.append(estimate);
  } else if (pending.size) actions.append(estimate, plan);
  render(0);
  if (!overLimit) update();
  host.replaceChildren(list, actions);
}
