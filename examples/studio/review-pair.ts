import type { AnalysisCandidate } from '@0disoft/banora/analysis';
import { pointToSgf } from '@0disoft/banora/sgf';
import { reviewCoordinate } from './review-coordinate.js';
import { featureText } from '../ui-language.js';

const text = featureText('training');

// Reuse the analysis view's candidate preview, including its pass and PV handling.
export function reviewPair(host: HTMLElement, detail: HTMLElement, signal: AbortSignal) {
  const buttons = host.querySelectorAll('button');
  let pair: AnalysisCandidate[] = [];
  let height = 0;
  function localize() {
    pair.forEach(({ move, scoreLoss }, i) => {
      const coordinate = move ? reviewCoordinate(move, height) : text('pass');
      buttons[i]!.textContent =
        (i ? text('recommendation') : text('played')) +
        ' ' +
        coordinate +
        (i ? '' : ' · −' + scoreLoss.toFixed(1));
    });
  }
  function candidate(rank: number) {
    return detail.querySelector<HTMLButtonElement>(`[data-analysis-select="${rank}"]`);
  }
  const observer = new MutationObserver(() => {
    pair.forEach(({ rank }, i) => {
      const target = candidate(rank);
      buttons[i]!.disabled = !target;
      buttons[i]!.setAttribute(
        'aria-pressed',
        String(target?.getAttribute('aria-pressed') === 'true'),
      );
      detail
        .querySelector(`[data-analysis-rank="${rank}"]`)
        ?.classList.add(i ? 'recommended' : 'played');
    });
  });
  function clear() {
    observer.disconnect();
    pair = [];
    host.hidden = true;
  }
  signal.addEventListener('abort', clear, { once: true });
  buttons.forEach((button, i) =>
    button.addEventListener(
      'click',
      () => {
        const move = pair[i];
        if (!move) return;
        if (button.getAttribute('aria-pressed') === 'true')
          detail.querySelector<HTMLButtonElement>('[data-analysis-return]')?.click();
        else candidate(move.rank)?.click();
      },
      { signal },
    ),
  );
  return {
    clear,
    localize,
    show(candidates: readonly AnalysisCandidate[], sgf: string | undefined, size: number) {
      clear();
      const actual = candidates.find((c) => (c.move ? pointToSgf(c.move) : '') === sgf);
      const best = candidates.find((c) => c.scoreLoss === 0);
      if (!actual?.scoreLoss || !best) return;
      height = size;
      pair = [actual, best];
      localize();
      host.hidden = false;
      observer.observe(detail, { childList: true, subtree: true });
    },
  };
}
