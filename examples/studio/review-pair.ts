import type { AnalysisCandidate } from '@0disoft/banora/analysis';
import { analysisCoordinate, type InteractiveAnalysisView } from '@0disoft/banora/analysis-view';
import { featureText } from '../ui-language.js';

const text = featureText('training');

// Reuse the analysis view's candidate preview, including its pass and PV handling.
export function reviewPair(host: HTMLElement, signal: AbortSignal) {
  const buttons = host.querySelectorAll('button');
  let pair: AnalysisCandidate[] = [];
  let height = 0;
  function localize() {
    pair.forEach(({ move, scoreLoss }, i) => {
      const coordinate = move ? analysisCoordinate(move, height) : text('pass');
      buttons[i]!.textContent =
        (i ? text('recommendation') : text('played')) +
        ' ' +
        coordinate +
        (i ? '' : ' · −' + scoreLoss.toFixed(1));
    });
  }

  let view: InteractiveAnalysisView | undefined;
  let unsubscribe: (() => void) | undefined;
  function clear() {
    unsubscribe?.();
    unsubscribe = undefined;
    view = undefined;
    pair = [];
    host.hidden = true;
  }
  signal.addEventListener('abort', clear, { once: true });
  buttons.forEach((button, i) =>
    button.addEventListener(
      'click',
      () => {
        const candidate = pair[i];
        if (!candidate || !view) return;
        if (button.getAttribute('aria-pressed') === 'true') view.returnToRoot();
        else view.previewCandidate(candidate.rank);
      },
      { signal },
    ),
  );
  return {
    clear,
    localize,
    show(
      target: InteractiveAnalysisView,
      played: AnalysisCandidate,
      recommended: AnalysisCandidate,
      size: number,
    ) {
      clear();
      view = target;
      pair = [played, recommended];
      height = size;
      localize();
      unsubscribe = target.subscribePreview(({ selectedRank, availableRanks }) => {
        pair.forEach(({ rank }, i) => {
          buttons[i]!.disabled = !availableRanks.includes(rank);
          buttons[i]!.setAttribute('aria-pressed', String(rank === selectedRank));
        });
      });
      host.hidden = false;
    },
  };
}
