import { AnalysisToken } from './analysis-cancellation.js';
import { providerFailure } from './analysis-provider.js';
import { normalizeAnalysisResult } from './analysis-result.js';
import type { AnalysisProvider, AnalysisRequest } from './analysis-types.js';

export type AnalysisOutcome = { ok: true; value: unknown } | { ok: false; error: unknown };

export function completeAnalysis(request: AnalysisRequest, outcome: AnalysisOutcome) {
  return outcome.ok
    ? normalizeAnalysisResult(request, outcome.value)
    : providerFailure(outcome.error);
}

/** Provider promises retain only this detachable delivery slot. */
export class AnalysisWork {
  readonly #token = new AnalysisToken();
  #deliver?: (outcome: AnalysisOutcome) => void;

  start(
    provider: AnalysisProvider,
    request: AnalysisRequest,
    deliver: (outcome: AnalysisOutcome) => void,
    synchronousFailure = false,
  ): void {
    this.#deliver = deliver;
    let work: Promise<unknown>;
    try {
      work = provider.analyze(request, this.#token);
    } catch (error) {
      if (synchronousFailure) {
        this.#deliver?.({ ok: false, error });
        return;
      }
      work = Promise.reject(error);
    }
    this.#observe(work);
  }

  #observe(work: Promise<unknown>): void {
    Promise.resolve(work).then(
      (value) => this.#deliver?.({ ok: true, value }),
      (error) => this.#deliver?.({ ok: false, error }),
    );
  }

  detach(): void {
    this.#deliver = undefined;
  }

  cancel(): void {
    this.detach();
    this.#token.cancel();
  }

  finish(): void {
    this.detach();
    this.#token.finish();
  }
}
