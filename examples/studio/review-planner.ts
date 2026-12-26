import { AnalysisReviewCache } from '@0disoft/banora/analysis';
import type { AnalysisReview, ReviewSelection } from '@0disoft/banora/analysis';
import { featureText, type FeatureKey } from '../ui-language.js';

const t = featureText('planner');

export function reviewPlanner(host: HTMLElement, signal: AbortSignal, change: () => void) {
  const cache = new AnalysisReviewCache();
  const tag = (key: FeatureKey<'planner'>) => '<span data-plan="' + key + '"></span>';
  const number = (key: 'from' | 'to' | 'budget') =>
    `<label>${tag(key)} <input type="number" min="${key === 'budget' ? 0 : 1}" id="review-${key}"></label>`;
  host.innerHTML = `<summary>${tag('title')}</summary>
    <p>${tag('help')}</p>
    <fieldset class="review-actions">
      <label>${tag('depth')} <select id="review-depth"><option>256</option><option>32</option></select></label>
      ${number('from')}${number('to')}
      <label>${tag('color')} <select id="review-turn">
        <option value="both" data-plan="both"></option>
        <option value="black" data-plan="black"></option>
        <option value="white" data-plan="white"></option>
      </select></label>
      <label>${tag('list')} <input id="review-list" maxlength="2048"></label>
      ${number('budget')}
      <label><input id="review-reuse" type="checkbox"> ${tag('reuse')}</label>
      <button type="button" class="button" id="review-clear-cache">${tag('clear')}</button>
      <button type="button" class="button" id="review-refine">${tag('refine')}</button>
      <button type="button" class="button" id="review-swap">${tag('swap')}</button>
    </fieldset>
    <output id="review-estimate"></output>`;
  const control = (name: string) => host.querySelector<HTMLButtonElement>('#review-' + name)!;
  const input = (name: string) => host.querySelector<HTMLInputElement>('#review-' + name)!;
  const depth = host.querySelector<HTMLSelectElement>('#review-depth')!;
  const turn = host.querySelector<HTMLSelectElement>('#review-turn')!;
  const estimate = host.querySelector('output')!;
  const numberValue = (name: string) =>
    input(name).validity.badInput
      ? NaN
      : input(name).value === ''
        ? undefined
        : input(name).valueAsNumber - (name === 'budget' ? 0 : 1);
  function selection(): ReviewSelection & {
    cache?: AnalysisReviewCache;
    reuseBeforeBudget: boolean;
  } {
    const list = input('list').value.trim();
    const color = turn.value;
    return {
      from: numberValue('from'),
      to: numberValue('to'),
      budget: numberValue('budget'),
      indices: list
        ? list.split(',').map((v) => (/^\d+$/.test(v.trim()) ? Number(v) - 1 : NaN))
        : undefined,
      color: color === 'black' || color === 'white' ? color : undefined,
      cache: input('reuse').checked ? cache : undefined,
      reuseBeforeBudget: input('reuse').checked,
    };
  }
  host.addEventListener('input', change, { signal });
  control('clear-cache').addEventListener(
    'click',
    () => {
      cache.clear();
      change();
    },
    { signal },
  );
  return {
    depth,
    selection,
    snapshot() {
      const values = ['from', 'to', 'budget', 'list'].map(
        (key) => [key, input(key).value] as const,
      );
      const color = turn.value;
      return () => {
        for (const [key, value] of values) input(key).value = value;
        turn.value = color;
      };
    },
    reset(indices: number[] = []) {
      for (const name of ['from', 'to', 'budget']) input(name).value = '';
      input('list').value = indices.map((i) => i + 1).join(',');
      turn.value = 'both';
    },
    render(source: AnalysisReview | undefined, busy: boolean, paired: boolean, canRefine: boolean) {
      for (const el of host.querySelectorAll<HTMLElement>('[data-plan]'))
        el.textContent = t(el.dataset.plan as FeatureKey<'planner'>);
      host.querySelector('fieldset')!.disabled = busy;
      depth.disabled = Boolean(source && (source.engine || source.readyCount || paired));
      if (source) {
        const value = String(source.limits.maxVisits);
        if (depth.options[2]?.value !== value) depth.remove(2);
        if (!['32', '256'].includes(value) && depth.length === 2)
          depth.add(new Option(value, value));
        depth.value = value;
      }
      control('swap').hidden = !paired;
      control('refine').hidden = paired || source?.limits.maxVisits !== 32;
      control('refine').disabled = !canRefine;
      if (!source) {
        estimate.textContent = '';
        return true;
      }
      try {
        const plan = source.plan(selection());
        const hits = source.rows.filter((r) => r.origin === 'cache').length;
        estimate.textContent = t(plan.positions.length === 1 ? 'estimateOne' : 'estimateMany', {
          positions: String(plan.positions.length),
          visits: String(plan.visits),
          deferred: String(plan.deferred),
          cached: String(cache.size),
          hits: String(hits),
        });
        return plan.positions.length > 0;
      } catch {
        estimate.textContent = t('invalid');
        return false;
      }
    },
  };
}
