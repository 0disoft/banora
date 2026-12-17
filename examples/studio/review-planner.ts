import { AnalysisReviewCache } from '@0disoft/banora/analysis';
import type { AnalysisReview, ReviewSelection } from '@0disoft/banora/analysis';
import { getUiLocale } from '../ui-language.js';

const labels = {
  title: ['Analysis budget and selection', '분석 예산과 국면 선택'],
  depth: ['Visits per position', '국면당 방문 수'],
  from: ['First position (#1 = start)', '시작 번호 (처음 1)'],
  to: ['Last position', '끝 번호'],
  color: ['To play', '둘 차례'],
  both: ['Both', '전체'],
  black: ['Black', '흑'],
  white: ['White', '백'],
  list: ['Position numbers (e.g. 1,3,6)', '국면 번호 (예 1,3,6)'],
  budget: ['Visit cap per run', '실행당 총 방문 수 한도'],
  reuse: ['Reuse verified answers in this session', '이번 세션의 검증된 결과 재사용'],
  clear: ['Clear cache', '캐시 삭제'],
  refine: ['Prepare 256 visits for mistakes', '실수 국면 256회 정밀 분석 준비'],
  swap: ['Switch review pass', '빠른 복기와 정밀 복기 전환'],
  help: [
    'Leave fields blank for all positions. After a 32-visit pass, use the loss filter below to prepare a separate review, largest loss first. Save each pass separately.',
    '빈칸은 전체입니다. 32회 분석 후 아래 손실 기준으로 실수가 큰 순서대로 별도 복기를 준비합니다. 두 복기는 각각 저장하세요.',
  ],
  invalid: [
    'Check the range, indices and visit cap.',
    '구간, 국면 번호와 방문 수 한도를 확인하세요.',
  ],
} as const;
const t = (key: keyof typeof labels) => labels[key][getUiLocale() === 'ko' ? 1 : 0];

export function reviewPlanner(host: HTMLElement, signal: AbortSignal, change: () => void) {
  const cache = new AnalysisReviewCache();
  const tag = (key: keyof typeof labels) => '<span data-plan="' + key + '"></span>';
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
  function selection(): ReviewSelection & { cache?: AnalysisReviewCache } {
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
        el.textContent = t(el.dataset.plan as keyof typeof labels);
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
        estimate.textContent =
          getUiLocale() === 'ko'
            ? `국면 ${plan.positions.length}개 · 최대 ${plan.visits}회 · 보류 ${plan.deferred}개 · 캐시 ${cache.size}개 (재사용 ${hits}개)`
            : `${plan.positions.length} ${plan.positions.length === 1 ? 'position' : 'positions'} · up to ${plan.visits} visits · ${plan.deferred} deferred · ${cache.size} cached (${hits} reused)`;
        return plan.positions.length > 0;
      } catch {
        estimate.textContent = t('invalid');
        return false;
      }
    },
  };
}
